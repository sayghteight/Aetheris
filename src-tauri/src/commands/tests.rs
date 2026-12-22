//! Pruebas de los comandos: se montan proyectos reales en carpetas temporales.

use super::*;

// `backup` aqui es el modulo de copias de seguridad de la aplicacion,
// no el submodulo de comandos que se llama igual.
use crate::backup;

/// Estado con un proyecto abierto en una carpeta temporal.
fn estado_de_prueba(root: &Path) -> (AppState, PathBuf) {
    let project = root.join("proyecto.aer");
    let conn = Connection::open(&project).unwrap();
    conn.execute(
        "CREATE TABLE IF NOT EXISTS project_metadata (
            id TEXT PRIMARY KEY, title TEXT, author TEXT, description TEXT,
            genre TEXT, synopsis TEXT, created_at TEXT, updated_at TEXT);",
        [],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO project_metadata
            (id, title, author, description, genre, synopsis, created_at, updated_at)
         VALUES ('proj-1', 'Proyecto de prueba', '', '', '', '', '', '');",
        [],
    )
    .unwrap();
    conn.execute("CREATE TABLE IF NOT EXISTS escenas (id TEXT);", [])
        .unwrap();
    conn.execute("INSERT INTO escenas VALUES ('a');", []).unwrap();

    let state = AppState::new();
    {
        let mut db = state.db.lock().unwrap();
        *db = Some(conn);
    }
    {
        let mut project_guard = state.project.lock().unwrap();
        *project_guard = Some(ProjectContext::with_root(
            "proj-1".to_string(),
            "Proyecto de prueba".to_string(),
            project.clone(),
            root.join("backups"),
        ));
    }

    (state, project)
}

#[test]
fn el_backup_automatico_solo_escribe_cuando_hay_cambios() {
    let root = std::env::temp_dir().join(format!("aetheria-flush-{}", Uuid::new_v4()));
    fs::create_dir_all(&root).unwrap();
    let (state, _project) = estado_de_prueba(&root);

    // Al abrir el proyecto el estado actual aun no esta respaldado: el
    // primer ciclo escribe el backup principal.
    assert!(flush_pending_backup(&state).unwrap());

    let main = {
        let guard = state.project.lock().unwrap();
        backup::main_backup_path(guard.as_ref().unwrap()).unwrap()
    };
    assert!(main.exists(), "el backup principal debe existir");

    // Sin cambios nuevos no se vuelve a escribir.
    assert!(!flush_pending_backup(&state).unwrap());

    // Tras una escritura si hay backup nuevo.
    {
        let db = state.db.lock().unwrap();
        db.as_ref()
            .unwrap()
            .execute("INSERT INTO escenas VALUES ('b');", [])
            .unwrap();
    }
    assert!(flush_pending_backup(&state).unwrap());

    // Y de nuevo, sin cambios, no se escribe.
    assert!(!flush_pending_backup(&state).unwrap());
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn restaurar_un_snapshot_devuelve_el_proyecto_a_su_estado_anterior() {
    let root = std::env::temp_dir().join(format!("aetheria-restore-{}", Uuid::new_v4()));
    fs::create_dir_all(&root).unwrap();
    let (state, project) = estado_de_prueba(&root);

    // Se crea un snapshot del estado actual.
    let snapshot = {
        let guard = state.db.lock().unwrap();
        let conn = guard.as_ref().unwrap();
        backup::create_snapshot(conn, state.project.lock().unwrap().as_ref().unwrap()).unwrap()
    };

    // Se cambia el contenido del proyecto.
    {
        let guard = state.db.lock().unwrap();
        guard
            .as_ref()
            .unwrap()
            .execute("UPDATE escenas SET id = 'cambiado';", [])
            .unwrap();
    }
    assert_eq!(leer_escenas(&project), vec!["cambiado"]);

    // Se restaura el snapshot.
    restore_snapshot_impl(&state, &snapshot.id).unwrap();
    assert_eq!(
        leer_escenas(&project),
        vec!["a"],
        "el proyecto vuelve al estado del snapshot"
    );

    // El estado anterior tambien queda guardado, por si hay que volver atras.
    let lista = {
        let guard = state.project.lock().unwrap();
        backup::list_snapshots(guard.as_ref().unwrap()).unwrap()
    };
    assert_eq!(lista.len(), 2, "se conserva el snapshot restaurado y el de seguridad");
    let _ = fs::remove_dir_all(&root);
}

/// Lee los identificadores de la tabla `escenas`.
fn leer_escenas(path: &Path) -> Vec<String> {
    let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY).unwrap();
    let mut stmt = conn.prepare("SELECT id FROM escenas;").unwrap();
    let ids = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .unwrap()
        .map(|r| r.unwrap())
        .collect();
    ids
}

#[test]
fn abrir_un_proyecto_no_se_queda_bloqueado() {
    let root = std::env::temp_dir().join(format!("aetheria-open-{}", Uuid::new_v4()));
    fs::create_dir_all(&root).unwrap();
    let project = root.join("proyecto.aer");

    // Base de datos de proyecto valida.
    {
        let conn = Connection::open(&project).unwrap();
        conn.execute(
            "CREATE TABLE IF NOT EXISTS project_metadata (
                id TEXT PRIMARY KEY, title TEXT, author TEXT, description TEXT,
                genre TEXT, synopsis TEXT, created_at TEXT, updated_at TEXT);",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO project_metadata
                (id, title, author, description, genre, synopsis, created_at, updated_at)
             VALUES (?1, 'Novela', '', '', '', '', '', '');",
            [Uuid::new_v4().to_string()],
        )
        .unwrap();
    }

    let state = std::sync::Arc::new(AppState::new());
    let ruta = project.to_string_lossy().to_string();

    // La apertura se ejecuta en un hilo aparte con un tiempo maximo: si el
    // mutex queda bloqueado, el test falla en lugar de colgarse.
    let (tx, rx) = std::sync::mpsc::channel();
    let estado_del_hilo = std::sync::Arc::clone(&state);
    std::thread::spawn(move || {
        let resultado = open_project_impl(&estado_del_hilo, &ruta);
        let _ = tx.send(resultado);
    });

    let respuesta = rx.recv_timeout(std::time::Duration::from_secs(20));
    assert!(
        respuesta.is_ok(),
        "abrir el proyecto se ha quedado bloqueado (deadlock)"
    );

    let meta = respuesta.unwrap().unwrap();
    assert_eq!(meta.title, "Novela");

    // El proyecto queda asociado a su carpeta de copias de seguridad.
    let guard = state.project.lock().unwrap();
    let ctx = guard.as_ref().unwrap();
    assert!(backup::main_backup_path(ctx).unwrap().exists());
    let carpeta = backup::project_backup_dir(ctx).unwrap();
    drop(guard);

    let _ = fs::remove_dir_all(&root);
    let _ = fs::remove_dir_all(&carpeta);
}

/// El frontend consume el wiki en camelCase. Los campos de Rust son
/// snake_case y el nombre en JSON lo decide `rename_all = "camelCase"`,
/// asi que un renombrado accidental romperia el contrato en silencio.
#[test]
fn el_wiki_se_sigue_serializando_en_camel_case() {
    let data = WikiData {
        categories: vec![WikiCategory {
            id: "cat-1".into(),
            name: "Personajes".into(),
            description: None,
            icon: None,
            color: None,
            sort_order: 1,
            created_at: "2026-01-01".into(),
            updated_at: "2026-01-02".into(),
        }],
        entry_types: vec![WikiEntryType {
            id: "type-1".into(),
            name_es: "Personaje".into(),
            name_en: "Character".into(),
            icon: "user".into(),
            color: "#fff".into(),
            detect_mentions: true,
        }],
        entries: vec![WikiEntry {
            id: "entry-1".into(),
            category_id: "cat-1".into(),
            entry_type: "type-1".into(),
            name: "Ana".into(),
            brief_description: Some("Protagonista".into()),
            icon: None,
            cover_image_id: None,
            is_featured: true,
            tags: vec![],
            metadata: serde_json::Value::Null,
            aliases: vec![],
            created_at: "2026-01-01".into(),
            updated_at: "2026-01-02".into(),
        }],
        blocks: vec![WikiBlock {
            id: "block-1".into(),
            entry_id: "entry-1".into(),
            block_order: 0,
            block_type: "rich-text".into(),
            content: serde_json::Value::Null,
            width: "full".into(),
            title: Some("Aspecto".into()),
            created_at: "2026-01-01".into(),
            updated_at: "2026-01-02".into(),
        }],
        relations: vec![WikiRelation {
            id: "rel-1".into(),
            source_entry_id: "entry-1".into(),
            target_entry_id: "entry-2".into(),
            relation_type: "ally".into(),
            description: None,
            created_at: "2026-01-01".into(),
        }],
    };

    let json = serde_json::to_value(&data).unwrap();

    // Categorias
    let categoria = &json["categories"][0];
    assert_eq!(categoria["sortOrder"], 1);
    assert_eq!(categoria["createdAt"], "2026-01-01");
    assert_eq!(categoria["updatedAt"], "2026-01-02");

    // Tipos de entrada
    assert_eq!(json["entryTypes"][0]["nameEs"], "Personaje");
    assert_eq!(json["entryTypes"][0]["nameEn"], "Character");

    // Entradas
    let entrada = &json["entries"][0];
    assert_eq!(entrada["categoryId"], "cat-1");
    assert_eq!(entrada["entryType"], "type-1");
    assert_eq!(entrada["briefDescription"], "Protagonista");
    assert_eq!(entrada["coverImageId"], serde_json::Value::Null);
    assert_eq!(entrada["isFeatured"], true);
    assert_eq!(entrada["createdAt"], "2026-01-01");
    assert_eq!(entrada["updatedAt"], "2026-01-02");

    // Bloques
    let bloque = &json["blocks"][0];
    assert_eq!(bloque["entryId"], "entry-1");
    assert_eq!(bloque["blockOrder"], 0);
    assert_eq!(bloque["width"], "full");
    assert_eq!(bloque["blockType"], "rich-text");
    assert_eq!(bloque["createdAt"], "2026-01-01");
    assert_eq!(bloque["updatedAt"], "2026-01-02");

    // Relaciones
    let relacion = &json["relations"][0];
    assert_eq!(relacion["sourceEntryId"], "entry-1");
    assert_eq!(relacion["targetEntryId"], "entry-2");
    assert_eq!(relacion["relationType"], "ally");
    assert_eq!(relacion["createdAt"], "2026-01-01");

    // Ninguna clave en snake_case debe filtrarse al JSON.
    let texto = json.to_string();
    for clave_prohibida in [
        "sort_order",
        "created_at",
        "updated_at",
        "name_es",
        "name_en",
        "category_id",
        "entry_type",
        "brief_description",
        "cover_image_id",
        "is_featured",
        "entry_id",
        "layout",
        "block_order",
        "block_type",
        "source_entry_id",
        "target_entry_id",
        "relation_type",
        "entry_types",
    ] {
        assert!(
            !texto.contains(clave_prohibida),
            "el JSON del wiki no debe exponer '{}'",
            clave_prohibida
        );
    }
}

/// El diccionario personal guarda las palabras que el usuario anade para
/// que el corrector no las marque, y las devuelve ordenadas.
#[test]
fn el_diccionario_personal_guarda_y_lista_las_palabras() {
    let root = std::env::temp_dir().join(format!("aetheria-dict-{}", Uuid::new_v4()));
    fs::create_dir_all(&root).unwrap();
    let (state, _project) = estado_de_prueba(&root);

    {
        let db = state.db.lock().unwrap();
        let conn = db.as_ref().unwrap();
        conn.execute(
            "CREATE TABLE IF NOT EXISTS personal_dictionary (
                word TEXT PRIMARY KEY,
                language TEXT NOT NULL DEFAULT 'es',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP);",
            [],
        )
        .unwrap();
    }

    {
        let db = state.db.lock().unwrap();
        let conn = db.as_ref().unwrap();

        add_personal_dictionary_word_impl(conn, "Aelthirion", "es").unwrap();
        add_personal_dictionary_word_impl(conn, "  Valquiria  ", "es").unwrap();

        // Anadir dos veces la misma palabra no la duplica.
        add_personal_dictionary_word_impl(conn, "Aelthirion", "es").unwrap();

        let palabras = get_personal_dictionary_impl(conn).unwrap();
        assert_eq!(palabras.len(), 2);
        assert_eq!(palabras[0].word, "Aelthirion");
        assert_eq!(palabras[1].word, "Valquiria");
        assert_eq!(palabras[0].language, "es");

        // Una palabra vacia se rechaza.
        assert!(add_personal_dictionary_word_impl(conn, "   ", "es").is_err());

        remove_personal_dictionary_word_impl(conn, "Aelthirion").unwrap();
        let palabras = get_personal_dictionary_impl(conn).unwrap();
        assert_eq!(palabras.len(), 1);
        assert_eq!(palabras[0].word, "Valquiria");
    }

    let _ = fs::remove_dir_all(&root);
}

#[test]
fn borrar_un_proyecto_elimina_el_archivo_y_sus_copias() {
    let root = std::env::temp_dir().join(format!("aetheria-borrar-{}", Uuid::new_v4()));
    fs::create_dir_all(&root).unwrap();
    let (state, proyecto) = estado_de_prueba(&root);

    // Las copias de seguridad y los snapshots viven en su propia carpeta.
    let copias = root.join("backups").join("proj-1");
    fs::create_dir_all(&copias).unwrap();
    fs::write(copias.join("project_backup.aer"), b"copia").unwrap();
    fs::create_dir_all(copias.join("snapshots")).unwrap();

    delete_project_impl(&state).unwrap();

    assert!(!proyecto.exists(), "el archivo del proyecto debe desaparecer");
    assert!(!copias.exists(), "las copias de seguridad deben desaparecer");

    // Y la aplicacion se queda sin proyecto abierto.
    assert!(state.db.lock().unwrap().is_none());
    assert!(state.project.lock().unwrap().is_none());

    let _ = fs::remove_dir_all(&root);
}

#[test]
fn borrar_un_proyecto_sin_proyecto_abierto_falla() {
    let state = AppState::new();
    assert!(delete_project_impl(&state).is_err());
}

#[test]
fn al_exportar_las_menciones_salen_sin_arroba() {
    let root = std::env::temp_dir().join(format!("aetheria-export-{}", Uuid::new_v4()));
    fs::create_dir_all(&root).unwrap();
    let conn = Connection::open(root.join("proyecto.aer")).unwrap();
    crate::database::initialize_database(&conn).unwrap();

    conn.execute(
        "INSERT INTO project_metadata (id, title, author) VALUES ('p1', 'La novela', 'Darthar');",
        [],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order) VALUES ('c1', NULL, 'Capitulo I', 'chapter', 0);",
        [],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order) VALUES ('s1', 'c1', 'Escena 1', 'scene', 0);",
        [],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO scene_contents (node_id, content, plain_text) VALUES ('s1', ?1, ?2);",
        rusqlite::params![
            r#"<p>Kael fue al <span data-character-mention data-id="1" data-name="Kael" data-type="character">@Kael</span> y volvio.</p>"#,
            "Kael fue al @Kael y volvio."
        ],
    )
    .unwrap();

    let manuscrito = build_export_manuscript(&conn, None, None).unwrap();

    // El contenido de la escena ya va limpio.
    let contenido = &manuscrito.chapters[0].scenes[0].content;
    assert!(
        !contenido.contains('@'),
        "la exportacion no debe llevar arrobas: {}",
        contenido
    );
    assert!(
        contenido.contains("Kael fue al Kael y volvio."),
        "el texto debe seguir ahi: {}",
        contenido
    );

    // Y en todos los formatos finales tampoco quedan arrobas.
    for (nombre, salida) in [
        ("html", crate::export::export_as_html(&manuscrito)),
        ("markdown", crate::export::export_as_markdown(&manuscrito)),
        ("txt", crate::export::export_as_txt(&manuscrito)),
    ] {
        assert!(!salida.contains("@Kael"), "el {} lleva arrobas", nombre);
    }

    let _ = fs::remove_dir_all(&root);
}

/// El Lore Master necesita saber, para cada entidad, en que escenas aparece y
/// para cada escena, que entidades contiene. Las dos vistas salen de la misma
/// lectura del manuscrito.
#[test]
fn las_apariciones_del_lore_se_leen_en_las_dos_direcciones() {
    let root = std::env::temp_dir().join(format!("aetheria-lore-{}", Uuid::new_v4()));
    fs::create_dir_all(&root).unwrap();
    let conn = Connection::open(root.join("proyecto.aer")).unwrap();
    crate::database::initialize_database(&conn).unwrap();

    conn.execute(
        "INSERT INTO universe_entries (id, category_id, entry_type, name) VALUES
            ('e-kael', 'cat-characters', 'character', 'Kael'),
            ('e-taberna', 'cat-locations', 'location', 'La Taberna Dorada');",
        [],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order) VALUES
            ('c1', NULL, 'Capitulo I', 'chapter', 0);",
        [],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order) VALUES
            ('s1', 'c1', 'La taberna', 'scene', 0),
            ('s2', 'c1', 'La huida', 'scene', 1);",
        [],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO scene_contents (node_id, content, plain_text) VALUES
            ('s1', ?1, ?2),
            ('s2', ?3, ?4);",
        rusqlite::params![
            r#"<p>Kael entro en <span data-character-mention data-id="e-kael" data-name="Kael" data-type="character">@Kael</span> La Taberna Dorada.</p>"#,
            "Kael entro en @Kael La Taberna Dorada.",
            r#"<p>Kael salio corriendo.</p>"#,
            "Kael salio corriendo."
        ],
    )
    .unwrap();

    // Las apariciones se calculan al guardar cada escena.
    crate::mentions::update_appearances_for_scene(
        &conn,
        &conn,
        "s1",
        "Kael entro en @Kael La Taberna Dorada.",
    )
    .unwrap();
    crate::mentions::update_appearances_for_scene(&conn, &conn, "s2", "Kael salio corriendo.")
        .unwrap();

    let apariciones = lore_appearances_impl(&conn, &conn).unwrap();

    // Por escena: que entidades hay en cada una.
    let en_la_taberna = &apariciones.by_scene["s1"];
    assert_eq!(en_la_taberna.len(), 2, "la escena tiene dos entidades");
    assert!(en_la_taberna.iter().any(|e| e.id == "e-kael"));
    assert!(en_la_taberna.iter().any(|e| e.id == "e-taberna"));

    // Por entidad: en que escenas aparece.
    let escenas_de_kael = &apariciones.by_entity["e-kael"];
    assert_eq!(escenas_de_kael.len(), 2, "Kael aparece en las dos escenas");
    assert_eq!(escenas_de_kael[0].scene_id, "s1");
    assert_eq!(escenas_de_kael[0].chapter_title, "Capitulo I");
    assert_eq!(escenas_de_kael[0].scene_title, "La taberna");

    // Y una escena sin contenido no genera entidades.
    assert!(!apariciones.by_scene.contains_key("s3"));

    let _ = fs::remove_dir_all(&root);
}

/// El corkboard y el Lore Master tienen que contar lo mismo.
///
/// Antes cada uno tenia sus propias reglas de coincidencia y sus resultados no
/// coincidian: un personaje aparecia en la ficha del lore y no en la tarjeta
/// del tablero. Ahora los dos leen la misma tabla.
#[test]
fn el_corkboard_y_el_lore_master_cuentan_lo_mismo() {
    let root = std::env::temp_dir().join(format!("aetheria-apariencias-{}", Uuid::new_v4()));
    fs::create_dir_all(&root).unwrap();
    let conn = Connection::open(root.join("proyecto.aer")).unwrap();
    crate::database::initialize_database(&conn).unwrap();

    conn.execute(
        "INSERT INTO universe_entries (id, category_id, entry_type, name) VALUES
            ('e-kael', 'cat-characters', 'character', 'Kael'),
            ('e-hermandad', 'cat-factions', 'faction', 'La Hermandad');",
        [],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order) VALUES
            ('c1', NULL, 'Capitulo I', 'chapter', 0),
            ('s1', 'c1', 'La taberna', 'scene', 0);",
        [],
    )
    .unwrap();

    // La faccion no se buscaba antes en el texto: solo los personajes y los
    // lugares. Ahora se buscan todos los tipos.
    crate::mentions::update_appearances_for_scene(
        &conn,
        &conn,
        "s1",
        "Kael se reunio con La Hermandad.",
    )
    .unwrap();

    let lore = lore_appearances_impl(&conn, &conn).unwrap();

    let state = AppState::new();
    {
        let mut db = state.db.lock().unwrap();
        *db = Some(conn);
    }
    let tablero = get_corkboard_data_impl(&state).unwrap();

    let en_el_tablero: Vec<String> = tablero.cards[0].entities.iter().map(|e| e.id.clone()).collect();
    let en_el_lore: Vec<String> = lore.by_scene["s1"].iter().map(|e| e.id.clone()).collect();

    assert_eq!(en_el_tablero, en_el_lore);
    assert_eq!(en_el_lore.len(), 2, "el personaje y la faccion");

    let _ = fs::remove_dir_all(&root);
}

/// ─── Metricas de escritura ───────────────────────────────────────────────────

/// Base de datos de un proyecto vacio, con el esquema completo.
fn conexion_de_prueba(root: &Path) -> Connection {
    let conn = Connection::open(root.join("proyecto.aer")).unwrap();
    crate::database::initialize_database(&conn).unwrap();
    conn
}

#[test]
fn el_guardado_de_una_escena_registra_las_palabras_del_dia() {
    let root = std::env::temp_dir().join(format!("aetheria-metricas-{}", Uuid::new_v4()));
    fs::create_dir_all(&root).unwrap();
    let conn = conexion_de_prueba(&root);

    conn.execute(
        "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order)
         VALUES ('c1', NULL, 'Capitulo I', 'chapter', 0);",
        [],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order)
         VALUES ('s1', 'c1', 'Escena 1', 'scene', 0);",
        [],
    )
    .unwrap();

    // Guardar la escena cuenta como escritura: cuatro palabras nuevas.
    save_scene_content(
        &conn,
        &conn,
        "s1",
        "<p>Una frase de prueba</p>",
        "Una frase de prueba",
    )
    .unwrap();

    let metrics = get_writing_metrics_impl(&conn).unwrap();

    assert_eq!(metrics.total_words, 4, "el manuscrito tiene cuatro palabras");
    assert_eq!(metrics.words_today, 4, "las cuatro palabras son de hoy");
    assert_eq!(metrics.words_7d, 4);
    assert_eq!(metrics.days_written, 1);
    assert_eq!(metrics.current_streak, 1);
    assert_eq!(metrics.total_chapters, 1);
    assert_eq!(metrics.total_scenes, 1);

    // Y el desglose por capitulo suma lo mismo.
    assert_eq!(metrics.chapters.len(), 1);
    assert_eq!(metrics.chapters[0].words, 4);
    assert_eq!(metrics.chapters[0].scenes, 1);
    assert_eq!(metrics.chapters[0].words_last_30d, 4);

    let _ = fs::remove_dir_all(&root);
}

#[test]
fn la_racha_cuenta_los_dias_seguidos_escribiendo() {
    let root = std::env::temp_dir().join(format!("aetheria-racha-{}", Uuid::new_v4()));
    fs::create_dir_all(&root).unwrap();
    let conn = conexion_de_prueba(&root);

    let today = chrono::Local::now().date_naive();

    // Tres días seguidos escribiendo, con 100, 200 y 300 palabras.
    for offset in 0..3i64 {
        let day = today - chrono::Duration::days(offset);
        let key = day.format("%Y-%m-%d").to_string();

        conn.execute(
            "INSERT INTO daily_writing_stats (day, words_added, total_words, sessions, active_minutes, scenes_touched)
             VALUES (?1, ?2, 0, 1, 15, 1);",
            rusqlite::params![key, 100 * (offset + 1)],
        )
        .unwrap();
    }

    let metrics = get_writing_metrics_impl(&conn).unwrap();

    assert_eq!(metrics.current_streak, 3, "la racha actual son tres días");
    assert_eq!(metrics.best_streak, 3);
    assert_eq!(metrics.days_written, 3);
    assert_eq!(metrics.words_7d, 600, "las tres sumas entran en la ventana de 7 días");
    assert_eq!(metrics.words_30d, 600);
    assert_eq!(metrics.total_sessions, 3);

    let _ = fs::remove_dir_all(&root);
}

#[test]
fn el_objetivo_diario_se_guarda_en_los_ajustes_de_la_novela() {    let root = std::env::temp_dir().join(format!("aetheria-objetivo-{}", Uuid::new_v4()));
    fs::create_dir_all(&root).unwrap();
    let conn = conexion_de_prueba(&root);

    let guardado = set_daily_goal_impl(&conn, 750).unwrap();
    assert_eq!(guardado, 750);

    let metrics = get_writing_metrics_impl(&conn).unwrap();
    assert_eq!(metrics.daily_goal, 750);

    // Un objetivo negativo se recorta a cero en vez de romper la barra.
    let recortado = set_daily_goal_impl(&conn, -10).unwrap();
    assert_eq!(recortado, 0);

    let _ = fs::remove_dir_all(&root);
}

#[test]
fn la_meta_diaria_del_pie_coincide_con_la_de_las_metricas() {
    let root = std::env::temp_dir().join(format!("aetheria-meta-{}", Uuid::new_v4()));
    fs::create_dir_all(&root).unwrap();
    let conn = conexion_de_prueba(&root);

    // El objetivo se guarda en los ajustes de la novela.
    set_daily_goal_impl(&conn, 750).unwrap();

    // Hoy se han escrito trescientas palabras.
    let key = chrono::Local::now().date_naive().format("%Y-%m-%d").to_string();
    conn.execute(
        "INSERT INTO daily_writing_stats (day, words_added, total_words, sessions, active_minutes, scenes_touched)
         VALUES (?1, ?2, 0, 1, 15, 1);",
        rusqlite::params![key, 300],
    )
    .unwrap();

    let progreso = get_daily_goal_progress_impl(&conn).unwrap();
    assert_eq!(progreso.daily_goal, 750);
    assert_eq!(progreso.words_today, 300);
    assert_eq!(progreso.goal_progress, 300.0 / 750.0);

    // Son las mismas cifras que da el informe completo de metricas.
    let metrics = get_writing_metrics_impl(&conn).unwrap();
    assert_eq!(metrics.daily_goal, progreso.daily_goal);
    assert_eq!(metrics.words_today, progreso.words_today);
    assert_eq!(metrics.goal_progress, progreso.goal_progress);

    let _ = fs::remove_dir_all(&root);
}

// ─── Actualizaciones de la aplicación ─────────────────────────────────────────

/// Release de GitHub para las pruebas del canal.
fn release_de_prueba(etiqueta: &str, pre_release: bool) -> updater::GithubRelease {
    updater::GithubRelease {
        tag_name: etiqueta.to_string(),
        prerelease: pre_release,
        draft: false,
        html_url: format!("https://github.com/sayghteight/Aetheris/releases/tag/{etiqueta}"),
        published_at: Some("2026-12-13T10:00:00Z".to_string()),
        body: Some("Notas de la version".to_string()),
    }
}

#[test]
fn cada_canal_elige_su_version() {
    let releases = vec![
        release_de_prueba("app-v0.2.3-beta.1", true),
        release_de_prueba("app-v0.2.2", false),
        release_de_prueba("app-v0.2.1", false),
    ];

    // El canal estable se queda con la ultima version que no es pre-release.
    let estable = updater::pick_release(&releases, UpdateChannel::Stable).unwrap();
    assert_eq!(estable.tag_name, "app-v0.2.2");

    // El canal beta se queda con la ultima marcada como pre-release.
    let beta = updater::pick_release(&releases, UpdateChannel::Beta).unwrap();
    assert_eq!(beta.tag_name, "app-v0.2.3-beta.1");

    // Sin pre-release publicadas no hay nada que instalar en el canal beta.
    let solo_estables = vec![release_de_prueba("app-v0.2.2", false)];
    assert!(updater::pick_release(&solo_estables, UpdateChannel::Beta).is_none());
}

#[test]
fn los_borradores_no_se_cuentan_como_versiones() {
    let mut borrador = release_de_prueba("app-v0.3.0", false);
    borrador.draft = true;

    let releases = vec![borrador, release_de_prueba("app-v0.2.2", false)];

    let estable = updater::pick_release(&releases, UpdateChannel::Stable).unwrap();
    assert_eq!(estable.tag_name, "app-v0.2.2");
}

#[test]
fn la_etiqueta_de_la_release_da_la_version() {
    assert_eq!(updater::version_from_tag("app-v0.2.2"), "0.2.2");
    assert_eq!(updater::version_from_tag("app-v0.2.3-beta.1"), "0.2.3-beta.1");
    assert_eq!(updater::version_from_tag("v1.0.0"), "1.0.0");
    assert_eq!(updater::version_from_tag("0.2.2"), "0.2.2");
}

#[test]
fn las_versions_se_comparan_como_semver() {
    use std::cmp::Ordering;

    // El nucleo manda sobre el prefijo.
    assert_eq!(updater::compare_versions("0.2.3", "0.2.2"), Ordering::Greater);
    assert_eq!(updater::compare_versions("0.2.2", "0.2.3"), Ordering::Less);
    assert_eq!(updater::compare_versions("0.2.2", "0.2.2"), Ordering::Equal);

    // Una beta de la version siguiente es mas nueva que la version instalada.
    assert_eq!(
        updater::compare_versions("0.2.3-beta.1", "0.2.2"),
        Ordering::Greater
    );

    // Y mas nueva que la estable de su propia version.
    assert_eq!(
        updater::compare_versions("0.2.3-beta.1", "0.2.3"),
        Ordering::Less
    );

    // Entre betas manda el numero de la iteracion.
    assert_eq!(
        updater::compare_versions("0.2.3-beta.2", "0.2.3-beta.1"),
        Ordering::Greater
    );
    assert_eq!(
        updater::compare_versions("0.2.3-beta.1", "0.2.3-beta.1"),
        Ordering::Equal
    );
}

/// Una entrada del feed de releases, tal y como lo sirve GitHub.
fn entrada_de_feed(tag: &str, actualizado: &str, notas: &str) -> String {
    format!(
        "<entry>\n\
         <id>tag:github.com,2008:Repository/1311987408/{tag}</id>\n\
         <updated>{actualizado}</updated>\n\
         <link rel=\"alternate\" type=\"text/html\" href=\"https://github.com/sayghteight/Aetheris/releases/tag/{tag}\"/>\n\
         <title>Aetheria v{tag}</title>\n\
         <content type=\"html\">{notas}</content>\n\
         </entry>",
        tag = tag,
        actualizado = actualizado,
        notas = notas,
    )
}

#[test]
fn el_feed_de_releases_se_lee_como_la_api() {
    let xml = format!(
        "<feed>{}</feed>",
        [
            entrada_de_feed(
                "app-v0.2.3-beta.1",
                "2026-12-15T17:25:22Z",
                "&lt;h3&gt;Added&lt;/h3&gt;\n&lt;ul&gt;\n&lt;li&gt;&lt;strong&gt;Una seccion nueva.&lt;/strong&gt; Mas texto.&lt;/li&gt;\n&lt;/ul&gt;"
            ),
            entrada_de_feed("app-v0.2.2", "2026-12-13T10:00:00Z", "&lt;p&gt;Notas de la estable.&lt;/p&gt;"),
        ]
        .join("")
    );

    let releases = updater::releases_del_feed(&xml);

    assert_eq!(releases.len(), 2);

    // La beta se reconoce por el sufijo de la version, como al publicarla.
    assert_eq!(releases[0].tag_name, "app-v0.2.3-beta.1");
    assert!(releases[0].prerelease);
    assert!(!releases[0].draft);
    assert_eq!(releases[0].published_at.as_deref(), Some("2026-12-15T17:25:22Z"));
    assert!(releases[0].html_url.contains("app-v0.2.3-beta.1"));

    // La estable no lo es.
    assert_eq!(releases[1].tag_name, "app-v0.2.2");
    assert!(!releases[1].prerelease);
    assert!(!releases[1].draft);
}

#[test]
fn las_notas_del_feed_se_leen_como_texto() {
    let notas = updater::notas_en_texto(
        "&lt;h3&gt;Added&lt;/h3&gt;\n&lt;ul&gt;\n&lt;li&gt;&lt;strong&gt;Una seccion nueva.&lt;/strong&gt; Mas texto.&lt;/li&gt;\n&lt;li&gt;Otro punto.&lt;/li&gt;\n&lt;/ul&gt;",
    );

    assert!(notas.contains("Added"));
    assert!(notas.contains("Una seccion nueva."));
    assert!(notas.contains("Mas texto."));
    assert!(notas.contains("Otro punto."));
    // Sin etiquetas y sin html escapado.
    assert!(!notas.contains('<'));
    assert!(!notas.contains("&lt;"));
}

#[test]
fn el_canal_se_elige_igual_con_el_feed() {
    let xml = format!(
        "<feed>{}</feed>",
        [
            entrada_de_feed("app-v0.2.3-beta.1", "2026-12-15T17:25:22Z", "&lt;p&gt;Beta.&lt;/p&gt;"),
            entrada_de_feed("app-v0.2.2", "2026-12-13T10:00:00Z", "&lt;p&gt;Estable.&lt;/p&gt;"),
        ]
        .join("")
    );

    let releases = updater::releases_del_feed(&xml);

    let estable = updater::pick_release(&releases, UpdateChannel::Stable).unwrap();
    assert_eq!(estable.tag_name, "app-v0.2.2");

    let beta = updater::pick_release(&releases, UpdateChannel::Beta).unwrap();
    assert_eq!(beta.tag_name, "app-v0.2.3-beta.1");
}

#[test]
fn desde_una_beta_se_puede_volver_a_la_estable() {
    // La estable es mas antigua que la beta instalada: se puede volver.
    assert!(updater::puede_volver_a_la_estable(
        Some("0.2.2"),
        "0.2.3-beta.2"
    ));

    // Si la estable es mas nueva, lo que hay es una actualizacion normal.
    assert!(!updater::puede_volver_a_la_estable(
        Some("0.2.3"),
        "0.2.3-beta.1"
    ));

    // Si ya se esta en la estable, no hay nada que hacer.
    assert!(!updater::puede_volver_a_la_estable(Some("0.2.2"), "0.2.2"));

    // Sin estable publicada no se puede volver a ninguna parte.
    assert!(!updater::puede_volver_a_la_estable(None, "0.2.3-beta.2"));
}

#[test]
fn la_beta_solo_se_anuncia_si_es_mas_nueva_que_la_instalada() {
    // Hay una beta mas nueva que la estable instalada: se ofrece.
    assert!(updater::puede_actualizar_a_la_beta(
        Some("0.2.3-beta.1"),
        "0.2.2"
    ));

    // La beta publicada es mas antigua que la instalada: no hay nada que
    // ofrecer, aunque la beta exista en GitHub.
    assert!(!updater::puede_actualizar_a_la_beta(
        Some("0.2.3-beta.1"),
        "0.2.3-beta.2"
    ));

    // La misma version no es una actualizacion.
    assert!(!updater::puede_actualizar_a_la_beta(
        Some("0.2.3-beta.2"),
        "0.2.3-beta.2"
    ));

    // Sin beta publicada no hay nada que ofrecer.
    assert!(!updater::puede_actualizar_a_la_beta(None, "0.2.2"));
}

#[test]
fn se_busca_la_release_de_una_version_concreta() {
    let xml = format!(
        "<feed>{}</feed>",
        [
            entrada_de_feed("app-v0.2.3-beta.1", "2026-12-15T17:25:22Z", "&lt;p&gt;Beta.&lt;/p&gt;"),
            entrada_de_feed("app-v0.2.2", "2026-12-13T10:00:00Z", "&lt;p&gt;Estable.&lt;/p&gt;"),
        ]
        .join("")
    );

    let releases = updater::releases_del_feed(&xml);

    // La estable, que es la que se instala al volver atras.
    let estable = updater::release_de_version(&releases, "0.2.2").unwrap();
    assert_eq!(estable.tag_name, "app-v0.2.2");
    assert!(!estable.prerelease);

    // La beta tambien se puede pedir por su numero.
    let beta = updater::release_de_version(&releases, "0.2.3-beta.1").unwrap();
    assert_eq!(beta.tag_name, "app-v0.2.3-beta.1");

    // Una version que no se ha publicado no se encuentra.
    assert!(updater::release_de_version(&releases, "0.2.1").is_none());
}

/// Monta una novela con el esquema anterior a la unificacion de apariciones.
///
/// Se crea el esquema actual y luego se deshace lo de la version 5: la tabla
/// unificada se borra y se recuperan las tres tablas antiguas.
fn novela_con_esquema_viejo(ruta: &Path) {
    let conn = Connection::open(ruta).unwrap();
    crate::database::create_schema(&conn).unwrap();
    crate::database::seed_entry_types(&conn).unwrap();
    crate::database::seed_categories(&conn).unwrap();
    crate::database::migrate_plotline_entries(&conn).unwrap();

    conn.execute("DROP TABLE entity_appearances;", []).unwrap();
    conn.execute(
        "CREATE TABLE character_appearances (
            id TEXT PRIMARY KEY,
            character_id TEXT NOT NULL,
            scene_id TEXT NOT NULL,
            chapter_id TEXT NOT NULL,
            part_id TEXT,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );",
        [],
    )
    .unwrap();
    conn.execute(
        "CREATE TABLE location_appearances (
            id TEXT PRIMARY KEY,
            location_id TEXT NOT NULL,
            scene_id TEXT NOT NULL,
            chapter_id TEXT NOT NULL,
            part_id TEXT,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );",
        [],
    )
    .unwrap();
    conn.execute(
        "CREATE TABLE scene_plotlines (
            scene_id TEXT NOT NULL,
            plotline_id TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (scene_id, plotline_id)
        );",
        [],
    )
    .unwrap();

    conn.execute(
        "INSERT INTO project_metadata (id, title, author) VALUES ('proj-1', 'Novela vieja', 'Darksoldiers');",
        [],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO universe_entries (id, category_id, entry_type, name) VALUES
            ('serena', 'cat-characters', 'character', 'Serena'),
            ('ciudad', 'cat-locations', 'location', 'La Ciudad'),
            ('trama', 'cat-plotlines', 'plotline', 'La busqueda');",
        [],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order) VALUES
            ('cap-1', NULL, 'Capitulo I', 'chapter', 1),
            ('esc-1', 'cap-1', 'La llegada', 'scene', 1);",
        [],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO character_appearances (id, character_id, scene_id, chapter_id)
         VALUES ('ap1', 'serena', 'esc-1', 'cap-1');",
        [],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO location_appearances (id, location_id, scene_id, chapter_id)
         VALUES ('la1', 'ciudad', 'esc-1', 'cap-1');",
        [],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO scene_plotlines (scene_id, plotline_id) VALUES ('esc-1', 'trama');",
        [],
    )
    .unwrap();

    // El texto de la escena: al migrar, las menciones se recalculan desde aqui.
    conn.execute(
        "INSERT INTO scene_contents (node_id, content, plain_text) VALUES
            ('esc-1', '<p>Serena llego a La Ciudad.</p>', 'Serena llego a La Ciudad.');",
        [],
    )
    .unwrap();

    conn.execute("PRAGMA user_version = 4;", []).unwrap();
}

#[test]
fn se_avisa_de_la_migracion_con_los_datos_que_hay() {
    let root = std::env::temp_dir().join(format!("aetheria-migracion-{}", Uuid::new_v4()));
    fs::create_dir_all(&root).unwrap();
    let proyecto = root.join("proyecto.aer");
    novela_con_esquema_viejo(&proyecto);

    let info = migration_info_impl(proyecto.to_str().unwrap()).unwrap();

    assert!(info.needed, "una novela con el esquema viejo necesita migracion");
    assert_eq!(info.from_version, 4);
    assert_eq!(info.to_version, crate::database::USER_VERSION);
    assert_eq!(info.entries, 3);
    assert_eq!(info.scenes, 1);
    assert_eq!(info.characters, 1);
    assert_eq!(info.locations, 1);
    assert_eq!(info.plotlines, 1);
    assert_eq!(info.appearances, 3);

    let _ = fs::remove_dir_all(&root);
}

#[test]
fn una_novela_al_dia_no_avisa_de_migracion() {
    let root = std::env::temp_dir().join(format!("aetheria-migracion-{}", Uuid::new_v4()));
    fs::create_dir_all(&root).unwrap();
    let proyecto = root.join("proyecto.aer");

    let conn = Connection::open(&proyecto).unwrap();
    crate::database::initialize_database(&conn).unwrap();
    drop(conn);

    let info = migration_info_impl(proyecto.to_str().unwrap()).unwrap();
    assert!(!info.needed);
    assert_eq!(info.from_version, crate::database::USER_VERSION);

    let _ = fs::remove_dir_all(&root);
}

#[test]
fn al_migrar_la_novela_queda_una_copia_de_como_estaba() {
    let root = std::env::temp_dir().join(format!("aetheria-migracion-{}", Uuid::new_v4()));
    fs::create_dir_all(&root).unwrap();
    let proyecto = root.join("proyecto.aer");
    novela_con_esquema_viejo(&proyecto);

    // La copia previa guarda la novela tal y como estaba, con su version.
    {
        let conn = Connection::open(&proyecto).unwrap();
        let ctx = ProjectContext::with_root(
            "proj-1".to_string(),
            "Novela vieja".to_string(),
            proyecto.clone(),
            root.join("backups"),
        );
        let copia = backup::backup_before_migration(&conn, &ctx, 4).unwrap();
        assert!(copia.exists(), "debe quedar una copia de la novela");
        assert_eq!(
            copia.file_name().unwrap().to_str().unwrap(),
            "antes-de-migrar-v4.aer"
        );
    }

    // Al abrir la novela se migra el esquema.
    {
        let conn = Connection::open(&proyecto).unwrap();
        crate::database::initialize_database(&conn).unwrap();
    }

    // A partir de ahi la novela ya no avisa de nada.
    let info = migration_info_impl(proyecto.to_str().unwrap()).unwrap();
    assert!(!info.needed);

    // Y las apariciones estan todas en la tabla nueva.
    {
        let conn = Connection::open(&proyecto).unwrap();
        let total: i32 = conn
            .query_row("SELECT COUNT(*) FROM entity_appearances;", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(total, 3);
    }

    let _ = fs::remove_dir_all(&root);
}

/// Al borrar una escena, los eventos de la linea temporal que apuntaban a ella
/// se quedan sin escena.
///
/// La linea temporal puede vivir en el archivo compartido de la saga, asi que la
/// clave foranea que lo impedia ya no puede vigilarlo: la limpieza se hace a
/// mano.
#[test]
fn al_borrar_una_escena_el_evento_se_queda_sin_escena() {
    let root = std::env::temp_dir().join(format!("aetheria-tiempo-{}", Uuid::new_v4()));
    fs::create_dir_all(&root).unwrap();

    // La novela, con su escena.
    let novela = Connection::open(root.join("novela.aer")).unwrap();
    crate::database::initialize_database(&novela).unwrap();
    novela
        .execute(
            "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order) VALUES
                ('cap-1', NULL, 'Capitulo I', 'chapter', 1),
                ('esc-1', 'cap-1', 'La llegada', 'scene', 1);",
            [],
        )
        .unwrap();

    // La linea temporal de la saga, en su propio archivo.
    let saga = Connection::open(root.join("saga.aer")).unwrap();
    crate::database::initialize_database(&saga).unwrap();
    saga.execute(
        "INSERT INTO timeline_events (id, scene_id, calendar_id, year, month, day, hour, minute, title, description)
         VALUES ('ev-1', 'esc-1', NULL, 1245, 3, 8, 10, 0, 'La llegada a la ciudad', NULL);",
        [],
    )
    .unwrap();

    delete_manuscript_node_impl(&novela, &saga, "esc-1").unwrap();

    let escena: Option<String> = saga
        .query_row(
            "SELECT scene_id FROM timeline_events WHERE id = 'ev-1';",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(escena, None, "el evento se queda sin escena");

    let _ = fs::remove_dir_all(&root);
}

