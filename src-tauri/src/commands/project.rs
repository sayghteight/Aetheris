//! Ciclo de vida del proyecto: crear, abrir, cerrar, ajustes y progreso.

use super::*;

// `backup` aqui es el modulo de copias de seguridad de la aplicacion,
// no el submodulo de comandos que se llama igual.
use crate::backup;

/// Lee el identificador del proyecto sin abrirlo en modo escritura.
///
/// Se usa para asociar los backups al proyecto correcto antes de que exista
/// una conexion activa.
fn peek_project_id(file_path: &Path) -> Option<String> {
    let conn = Connection::open_with_flags(file_path, OpenFlags::SQLITE_OPEN_READ_ONLY).ok()?;
    conn.query_row("SELECT id FROM project_metadata LIMIT 1;", [], |row| {
        row.get::<_, String>(0)
    })
    .ok()
}

/// Prepara la base de datos de una novela recien creada.
///
/// Deja el archivo con el esquema completo y los metadatos iniciales, y
/// devuelve el identificador del proyecto. Se usa tanto para las novelas de
/// la biblioteca como para las que se crean dentro de una saga: en los dos
/// casos el archivo `.aer` es un proyecto completo y aparte.
pub(crate) fn inicializar_novela(
    conn: &Connection,
    title: &str,
    author: &str,
    genre: Option<&str>,
    synopsis: Option<&str>,
) -> Result<String, String> {
    // Inicializar tablas
    initialize_database(conn)
        .map_err(|e| format!("Error inicializando la estructura de datos: {}", e))?;

    let project_id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO project_metadata (id, title, author, description, genre, synopsis) VALUES (?1, ?2, ?3, ?4, ?5, ?6);",
        (&project_id, title, author, &"", &genre, &synopsis),
    )
    .map_err(|e| format!("Error guardando metadatos iniciales: {}", e))?;

    Ok(project_id)
}

#[tauri::command]
pub fn create_project(
    state: State<'_, AppState>,
    app: tauri::AppHandle,
    path: String,
    title: String,
    author: String,
    genre: Option<String>,
    synopsis: Option<String>,
) -> Result<ProjectMetadata, String> {
    // En Android la ruta del dialogo se ignora: la novela se crea dentro de la
    // carpeta de la aplicacion, porque SQLite necesita un archivo de verdad.
    let file_path = common::ruta_de_proyecto_nuevo(&app, &path, &title)?;

    // Validar extensión
    if file_path.extension().map_or(true, |ext| ext != "aer") {
        return Err("La extensión del archivo debe ser .aer".to_string());
    }

    // Si el archivo ya existia, su estado anterior se conserva en el sistema
    // nuevo de copias de seguridad antes de sobrescribirlo.
    if file_path.exists() {
        if let Some(existing_id) = peek_project_id(&file_path) {
            let previous = ProjectContext::new(
                existing_id,
                title.clone(),
                file_path.clone(),
            );
            let _ = backup::migrate_legacy_backups(&previous);
            if let Ok(conn) =
                Connection::open_with_flags(&file_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
            {
                let _ = backup::update_main_backup(&conn, &previous);
            }
        }
    }

    // Conectar/Crear base de datos
    let conn = Connection::open(&file_path)
        .map_err(|e| format!("No se pudo crear el archivo del proyecto: {}", e))?;

    // Crear metadatos iniciales
    let project_id =
        inicializar_novela(&conn, &title, &author, genre.as_deref(), synopsis.as_deref())?;

    let meta = ProjectMetadata {
        id: project_id,
        title,
        author: Some(author),
        description: Some("".to_string()),
        genre,
        synopsis,
        created_at: Some(chrono::Utc::now().to_rfc3339()),
        updated_at: Some(chrono::Utc::now().to_rfc3339()),
    };

    // Almacenar conexión en el estado global.
    //
    // El bloque es importante: el guardia del mutex se suelta al cerrarlo, y
    // `flush_pending_backup` vuelve a pedir ese mismo mutex. Si el guardia
    // siguiera vivo, el hilo se quedaria esperando para siempre.
    //
    // La saga se suelta tambien: un proyecto nuevo no pertenece a ninguna.
    {
        let (mut db_guard, mut saga_guard) = state.conexiones()?;
        *db_guard = Some(conn);
        *saga_guard = None;
    }

    // El proyecto queda asociado a su carpeta de copias de seguridad y se
    // guarda una primera copia del estado recien creado.
    let ctx = ProjectContext::new(
        meta.id.clone(),
        meta.title.clone(),
        file_path.to_path_buf(),
    );
    {
        let mut project = state.project.lock().map_err(|_| "Error bloqueando estado")?;
        *project = Some(ctx.clone());
    }
    let _ = flush_pending_backup(&state);

    Ok(meta)
}

/// Que hay que actualizar en un proyecto con la base de datos antigua.
///
/// Se lee antes de abrir la novela: el frontend lo usa para mostrar un modal
/// que explica lo que va a pasar y cuantos datos hay en juego. El proyecto no
/// se toca: aqui solo se cuenta.
#[tauri::command]
pub fn get_project_migration_info(path: String) -> Result<MigrationInfo, String> {
    migration_info_impl(&path)
}

/// La lectura de la informacion de migracion, separada del comando para poder
/// probarla.
pub fn migration_info_impl(path: &str) -> Result<MigrationInfo, String> {
    let file_path = Path::new(path);

    // Un proyecto que no existe no hay que migrarlo: se dira al abrir.
    if !file_path.exists() {
        return Ok(MigrationInfo::default());
    }

    // Solo lectura: mirar un proyecto no puede cambiarlo. Si tiene un WAL
    // pendiente SQLite no lo abre en solo lectura, asi que se reintenta con una
    // conexion normal (que tampoco altera los datos).
    let conn = Connection::open_with_flags(file_path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
        .or_else(|_| Connection::open(file_path))
        .map_err(|e| format!("Error abriendo el proyecto: {}", e))?;

    let from_version: i32 = conn
        .query_row("PRAGMA user_version;", [], |row| row.get(0))
        .unwrap_or(0);
    let to_version = crate::database::USER_VERSION;

    if from_version >= to_version {
        return Ok(MigrationInfo {
            needed: false,
            from_version,
            to_version,
            ..Default::default()
        });
    }

    let entries = count_rows(&conn, "SELECT COUNT(*) FROM universe_entries;");
    let scenes = count_rows(&conn, "SELECT COUNT(*) FROM manuscript_nodes WHERE type = 'scene';");

    // Las apariciones pueden estar en la tabla unificada (version 5) o
    // repartidas en las tres tablas antiguas: se cuentan donde esten para que
    // el modal diga la verdad tanto si la novela viene de la version 4 como de
    // la 5.
    let (characters, locations, plotlines, appearances) = if table_exists(&conn, "entity_appearances")
    {
        (
            count_appearances_by_type(&conn, "character"),
            count_appearances_by_type(&conn, "location"),
            count_appearances_by_type(&conn, "plotline"),
            count_rows(&conn, "SELECT COUNT(*) FROM entity_appearances;"),
        )
    } else {
        let characters = count_rows(&conn, "SELECT COUNT(*) FROM character_appearances;");
        let locations = count_rows(&conn, "SELECT COUNT(*) FROM location_appearances;");
        let plotlines = count_rows(&conn, "SELECT COUNT(*) FROM scene_plotlines;");
        (
            characters,
            locations,
            plotlines,
            characters + locations + plotlines,
        )
    };

    Ok(MigrationInfo {
        needed: true,
        from_version,
        to_version,
        entries,
        scenes,
        appearances,
        characters,
        locations,
        plotlines,
    })
}

/// Dice si existe una tabla.
fn table_exists(conn: &Connection, tabla: &str) -> bool {
    conn.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1;",
        [tabla],
        |row| row.get::<_, i32>(0),
    )
    .unwrap_or(0)
        > 0
}

/// Cuenta las apariciones de las entidades de un tipo concreto.
fn count_appearances_by_type(conn: &Connection, tipo: &str) -> i32 {
    conn.query_row(
        "SELECT COUNT(*) FROM entity_appearances a
         JOIN universe_entries e ON e.id = a.entity_id
         WHERE e.entry_type = ?1;",
        [tipo],
        |row| row.get::<_, i64>(0),
    )
    .unwrap_or(0) as i32
}

/// Cuenta las filas de una consulta, o cero si la tabla no existe.
///
/// En un proyecto viejo algunas tablas todavia no estan: que falten no es un
/// error, es solo que no hay nada que migrar de ahi.
fn count_rows(conn: &Connection, sql: &str) -> i32 {
    conn.query_row(sql, [], |row| row.get::<_, i64>(0)).unwrap_or(0) as i32
}

#[tauri::command]
pub fn open_project(
    state: State<'_, AppState>,
    app: tauri::AppHandle,
    path: String,
) -> Result<ProjectMetadata, String> {
    // En Android el selector devuelve un URI `content://`: se copia a la
    // carpeta de la aplicacion y se abre la copia.
    let ruta = common::preparar_proyecto_para_abrir(&app, &path)?;

    open_project_impl(&state, &ruta.to_string_lossy())
}

/// Logica de apertura de un proyecto, separada del comando para poder probarla.
pub fn open_project_impl(state: &AppState, path: &str) -> Result<ProjectMetadata, String> {
    let file_path = Path::new(path);

    if !file_path.exists() {
        return Err("El archivo del proyecto no existe".to_string());
    }

    if file_path.extension().map_or(true, |ext| ext != "aer") {
        return Err("El archivo no tiene extensión .aer válida".to_string());
    }

    let conn = Connection::open(file_path)
        .map_err(|e| format!("Error abriendo base de datos: {}", e))?;

    // Si la novela pertenece a una saga, su universo no esta en su propio
    // archivo: esta en el archivo compartido de la saga, que todas las novelas
    // de la saga ven igual.
    let saga = saga::contexto_de_saga(file_path)?;

    // Si la novela viene de una version antigua, se guarda una copia antes de
    // migrarla: asi se puede volver atras si algo saliera mal.
    let version: i32 = conn
        .query_row("PRAGMA user_version;", [], |row| row.get(0))
        .unwrap_or(0);
    if version < crate::database::USER_VERSION {
        let (id, titulo) = read_project_metadata(&conn)
            .map(|m| (m.id, m.title))
            .unwrap_or_else(|_| ("proyecto".to_string(), "Proyecto".to_string()));
        let ctx = ProjectContext::new(id, titulo, file_path.to_path_buf());
        if let Err(e) = crate::backup::backup_before_migration(&conn, &ctx, version) {
            eprintln!("[aetheria] No se pudo guardar la copia previa a la migracion: {}", e);
        }
    }

    // Asegurar estructura. Las apariciones se recalculan con los nombres del
    // universo, que pueden estar en el archivo de la saga.
    let universo = saga.as_ref().map(|s| &s.conn).unwrap_or(&conn);
    initialize_database_with_universe(&conn, universo)
        .map_err(|e| format!("Error actualizando estructura de datos: {}", e))?;

    // Las métricas de escritura se preparan al abrir el proyecto: se crea la
    // fila de totales y se deduce el histórico que se puede sacar de las
    // revisiones ya guardadas.
    let _ = metrics::ensure_stats_initialized(&conn);

    // Obtener metadatos
    let meta = read_project_metadata(&conn)?;

    // El proyecto queda asociado a su carpeta de copias de seguridad.
    let ctx = ProjectContext::new(
        meta.id.clone(),
        meta.title.clone(),
        file_path.to_path_buf(),
    );
    {
        let mut project = state.project.lock().map_err(|_| "Error bloqueando estado")?;
        *project = Some(ctx.clone());
    }

    // Los backups que dejo el sistema antiguo se migran al nuevo sistema y
    // sus archivos `.bak` se eliminan.
    let _ = backup::migrate_legacy_backups(&ctx);

    // Ahora stmt ya no existe y podemos mover la conexión.
    //
    // El guardia del mutex se suelta al cerrar el bloque: `flush_pending_backup`
    // vuelve a pedir ese mismo mutex y, si siguiera vivo, la aplicacion se
    // quedaria esperando para siempre.
    //
    // La saga se guarda junto a la novela: con ella abierta, el universo se
    // busca en el archivo compartido en lugar de en el de la novela.
    {
        let (mut db_guard, mut saga_guard) = state.conexiones()?;
        *db_guard = Some(conn);
        *saga_guard = saga;
    }

    // Primera copia del backup principal con el estado recien abierto.
    let _ = flush_pending_backup(state);

    Ok(meta)
}

#[tauri::command]
pub fn get_project_settings(state: State<'_, AppState>) -> Result<ProjectSettings, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_ok_or("No hay proyecto abierto")?;

    let mut stmt = conn
        .prepare(
            "SELECT theme, focus_mode, auto_save_enabled, auto_save_interval_minutes, language, writing_style, updated_at, centered_writing_mode, centered_writing_position
             FROM project_settings WHERE id = 'default' LIMIT 1;",
        )
        .map_err(|e| e.to_string())?;

    let settings = stmt
        .query_row([], |row| {
            Ok(ProjectSettings {
                theme: row.get(0)?,
                focus_mode: row.get(1)?,
                auto_save_enabled: row.get(2)?,
                auto_save_interval_minutes: row.get(3)?,
                language: row.get(4)?,
                writing_style: row.get(5)?,
                updated_at: row.get(6)?,
                centered_writing_mode: row.get(7)?,
                centered_writing_position: row.get(8)?,
            })
        })
        .unwrap_or_else(|_| ProjectSettings::default());

    Ok(settings)
}

#[tauri::command]
pub fn update_project_settings(
    state: State<'_, AppState>,
    settings: ProjectSettings,
) -> Result<ProjectSettings, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_ok_or("No hay proyecto abierto")?;

    conn.execute(
        "INSERT INTO project_settings (id, theme, focus_mode, auto_save_enabled, auto_save_interval_minutes, language, writing_style, updated_at, centered_writing_mode, centered_writing_position)
         VALUES ('default', ?1, ?2, ?3, ?4, ?5, ?6, CURRENT_TIMESTAMP, ?7, ?8)
         ON CONFLICT(id) DO UPDATE SET
            theme = excluded.theme,
            focus_mode = excluded.focus_mode,
            auto_save_enabled = excluded.auto_save_enabled,
            auto_save_interval_minutes = excluded.auto_save_interval_minutes,
            language = excluded.language,
            writing_style = excluded.writing_style,
            updated_at = CURRENT_TIMESTAMP,
            centered_writing_mode = excluded.centered_writing_mode,
            centered_writing_position = excluded.centered_writing_position;",
        (
            &settings.theme,
            &settings.focus_mode,
            settings.auto_save_enabled,
            settings.auto_save_interval_minutes,
            &settings.language,
            &settings.writing_style,
            settings.centered_writing_mode,
            settings.centered_writing_position,
        ),
    )
    .map_err(|e| format!("Error guardando configuración: {}", e))?;

    Ok(settings)
}

// ─── Personal Dictionary Commands ───────────────────────────────────────────────
// Palabras que el corrector ortografico no debe marcar como error.

#[tauri::command]
pub fn update_project_metadata(
    state: State<'_, AppState>,
    title: String,
    author: String,
    description: String,
    genre: Option<String>,
    synopsis: Option<String>,
) -> Result<ProjectMetadata, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_ok_or("No hay proyecto abierto")?;

    conn.execute(
        "UPDATE project_metadata SET title = ?1, author = ?2, description = ?3, genre = ?4, synopsis = ?5, updated_at = CURRENT_TIMESTAMP WHERE id = (SELECT id FROM project_metadata LIMIT 1);",
        (&title, &author, &description, &genre, &synopsis),
    )
    .map_err(|e| format!("Error actualizando metadatos: {}", e))?;

    let mut stmt = conn
        .prepare(
            "SELECT id, title, author, description, genre, synopsis, created_at, updated_at FROM project_metadata LIMIT 1;",
        )
        .map_err(|e| e.to_string())?;

    let metadata = stmt
        .query_row([], |row| {
            Ok(ProjectMetadata {
                id: row.get(0)?,
                title: row.get(1)?,
                author: row.get(2)?,
                description: row.get(3)?,
                genre: row.get(4)?,
                synopsis: row.get(5)?,
                created_at: row.get(6)?,
                updated_at: row.get(7)?,
            })
        })
        .map_err(|e| format!("No se pudieron recuperar los metadatos: {}", e))?;

    Ok(metadata)
}

#[tauri::command]
pub fn close_project(state: State<'_, AppState>) -> Result<(), String> {
    // Ultima copia de seguridad antes de soltar la base de datos.
    let _ = flush_pending_backup(&state);

    close_project_impl(&state)
}

/// Cierra la base de datos y suelta el proyecto abierto.
///
/// No escribe la copia de seguridad final: el borrado del proyecto usa esta
/// misma funcion, y ahí lo que se quiere es quitarlo todo, no respaldarlo.
pub(crate) fn close_project_impl(state: &AppState) -> Result<(), String> {
    let mut db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    *db_guard = None; // Cierra la conexión implícitamente al hacer drop
    drop(db_guard);

    // La saga se cierra tambien: su base compartida no se queda abierta.
    let mut saga_guard = state.saga.lock().map_err(|_| "Error bloqueando estado")?;
    *saga_guard = None;
    drop(saga_guard);

    let mut project = state.project.lock().map_err(|_| "Error bloqueando estado")?;
    *project = None;
    Ok(())
}

/// Borra del disco el proyecto abierto, con sus copias de seguridad.
///
/// No recibe ninguna ruta: solo puede borrar el proyecto que esta abierto, de
/// modo que el comando no pueda usarse para eliminar archivos arbitrarios.
///
/// Se cierra la base de datos antes de borrar, porque en Windows no se puede
/// eliminar un fichero que sigue abierto.
#[tauri::command]
pub fn delete_project(state: State<'_, AppState>) -> Result<(), String> {
    delete_project_impl(&state)
}

/// Borra del disco el proyecto abierto, con sus copias de seguridad.
///
/// No recibe ninguna ruta: solo puede borrar el proyecto que esta abierto, de
/// modo que el comando no pueda usarse para eliminar archivos arbitrarios.
///
/// Se cierra la base de datos antes de borrar, porque en Windows no se puede
/// eliminar un fichero que sigue abierto.
pub(crate) fn delete_project_impl(state: &AppState) -> Result<(), String> {
    let ctx = {
        let guard = state.project.lock().map_err(|_| "Error bloqueando estado")?;
        guard.as_ref().ok_or("No hay proyecto abierto")?.clone()
    };

    let backup_dir = backup::project_backup_path(&ctx);

    // Si la novela era de una saga, sale de la lista de la saga: el archivo se
    // borra y la saga no puede seguir apuntando a el.
    if let Some(saga_dir) = saga::carpeta_de_saga_de_novela(&ctx.project_path) {
        saga::quitar_novela_del_manifiesto(&saga_dir, &ctx.project_path)?;
    }

    close_project_impl(state)?;

    if ctx.project_path.exists() {
        fs::remove_file(&ctx.project_path)
            .map_err(|e| format!("No se pudo eliminar el archivo del proyecto: {}", e))?;
    }

    // Las copias de seguridad y los snapshots de este proyecto.
    if backup_dir.exists() {
        fs::remove_dir_all(&backup_dir)
            .map_err(|e| format!("No se pudieron eliminar las copias de seguridad: {}", e))?;
    }

    // Y su entrada en la lista de proyectos recientes.
    remove_recent_project(&ctx.project_path)?;

    Ok(())
}

/// Quita un proyecto de la lista de recientes.
///
/// La lista tambien se filtra al leerla (los proyectos que ya no existen no se
/// muestran), pero aqui se limpia de verdad para no dejar entradas muertas.
pub(crate) fn remove_recent_project(path: &Path) -> Result<(), String> {
    let recent_path = get_recent_projects_path()?;

    if !recent_path.exists() {
        return Ok(());
    }

    let content = fs::read_to_string(&recent_path)
        .map_err(|e| format!("Error leyendo proyectos recientes: {}", e))?;

    let mut projects: Vec<RecentProject> = serde_json::from_str(&content).unwrap_or_default();
    let antes = projects.len();
    projects.retain(|p| !same_path(&p.path, path));

    // Si el proyecto no estaba en la lista, no se toca el fichero.
    if projects.len() == antes {
        return Ok(());
    }

    if projects.is_empty() {
        fs::remove_file(&recent_path)
            .map_err(|e| format!("No se pudo actualizar la lista de proyectos recientes: {}", e))?;
        return Ok(());
    }

    let content = serde_json::to_string_pretty(&projects)
        .map_err(|e| format!("Error serializando proyectos recientes: {}", e))?;

    fs::write(&recent_path, content)
        .map_err(|e| format!("No se pudo actualizar la lista de proyectos recientes: {}", e))?;

    Ok(())
}

/// Compara dos rutas del mismo fichero.
///
/// En Windows la misma ruta se puede escribir con separadores distintos o con
/// otras mayusculas, asi que se comparan normalizadas y en minusculas.
fn same_path(a: &str, b: &Path) -> bool {
    let normalize = |p: &str| p.replace('\\', "/").to_lowercase();
    normalize(a) == normalize(&b.to_string_lossy())
}

#[tauri::command]
pub fn reset_project(state: State<'_, AppState>) -> Result<(), String> {
    let conn = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = conn.as_ref().ok_or("No hay proyecto abierto")?;

    // Resetear project_settings a defaults
    conn.execute(
        "DELETE FROM project_settings WHERE id = 'default';",
        [],
    ).map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO project_settings (id, theme, focus_mode, auto_save_enabled, auto_save_interval_minutes, language, writing_style, updated_at, centered_writing_mode, centered_writing_position)
         VALUES ('default', 'midnight', 'standard', 1, 5, 'es', 'creative', CURRENT_TIMESTAMP, 0, 50);",
        [],
    ).map_err(|e| e.to_string())?;

    // Limpiar manuscript_nodes (CASCADE elimina scene_contents)
    conn.execute("DELETE FROM manuscript_nodes;", []).map_err(|e| e.to_string())?;

    // Limpiar universe_entities (CASCADE elimina entity_relations)
    conn.execute("DELETE FROM universe_entities;", []).map_err(|e| e.to_string())?;

    // Limpiar timeline
    conn.execute("DELETE FROM timeline_events;", []).map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM custom_calendars;", []).map_err(|e| e.to_string())?;

    // Limpiar commits
    conn.execute("DELETE FROM commit_changes;", []).map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM commits;", []).map_err(|e| e.to_string())?;

    // Rebuild FTS index
    conn.execute("DELETE FROM fts_index;", []).map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
pub fn get_project_progress(path: String) -> Result<ProjectProgress, String> {
    let file_path = Path::new(&path);
    if !file_path.exists() {
        return Err("El archivo del proyecto no existe".to_string());
    }

    // Solo lectura: la biblioteca nunca debe modificar un proyecto que esta
    // cerrado. Si el fichero tiene un WAL pendiente, SQLite no puede abrirlo
    // en solo lectura, asi que se reintenta con una conexion normal (que
    // tampoco altera los datos).
    let conn = Connection::open_with_flags(file_path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
        .or_else(|_| Connection::open(file_path))
        .map_err(|e| format!("Error abriendo el proyecto: {}", e))?;

    let scenes_total: u32 = conn
        .query_row(
            "SELECT COUNT(*) FROM manuscript_nodes WHERE type = 'scene';",
            [],
            |row| row.get::<_, i64>(0),
        )
        .unwrap_or(0) as u32;

    let scenes_written: u32 = conn
        .query_row(
            "SELECT COUNT(*) FROM scene_contents sc
             JOIN manuscript_nodes mn ON mn.id = sc.node_id
             WHERE mn.type = 'scene'
               AND sc.content IS NOT NULL
               AND TRIM(sc.content) != '';",
            [],
            |row| row.get::<_, i64>(0),
        )
        .unwrap_or(0) as u32;

    // El estado del workspace vive dentro del propio proyecto, asi que permite
    // recuperar la escena en la que se estaba trabajando.
    let active_scene_id = conn
        .query_row(
            "SELECT data FROM workspace_state WHERE id = 'default' LIMIT 1;",
            [],
            |row| row.get::<_, String>(0),
        )
        .ok()
        .and_then(|data| serde_json::from_str::<WorkspaceState>(&data).ok())
        .and_then(|workspace| workspace.active_scene_id);

    let last_scene_title = active_scene_id.and_then(|scene_id| {
        conn.query_row(
            "SELECT title FROM manuscript_nodes WHERE id = ?1;",
            [&scene_id],
            |row| row.get::<_, String>(0),
        )
        .ok()
    });

    Ok(ProjectProgress {
        last_scene_title,
        scenes_total,
        scenes_written,
    })
}

fn get_recent_projects_path() -> Result<PathBuf, String> {
    Ok(get_config_dir()?.join("recent_projects.json"))
}

#[tauri::command]
pub fn get_recent_projects() -> Result<Vec<RecentProject>, String> {
    let path = get_recent_projects_path()?;

    if !path.exists() {
        return Ok(Vec::new());
    }

    let content = fs::read_to_string(&path)
        .map_err(|e| format!("Error leyendo proyectos recientes: {}", e))?;

    let projects: Vec<RecentProject> = serde_json::from_str(&content)
        .unwrap_or_default();

    // Filtrar proyectos que ya no existen
    let existing: Vec<RecentProject> = projects
        .into_iter()
        .filter(|p| Path::new(&p.path).exists())
        .collect();

    Ok(existing)
}

#[tauri::command]
pub fn add_recent_project(
    path: String,
    title: String,
    author: Option<String>,
    genre: Option<String>,
    kind: Option<String>,
) -> Result<(), String> {
    let recent_path = get_recent_projects_path()?;

    let mut projects: Vec<RecentProject> = if recent_path.exists() {
        let content = fs::read_to_string(&recent_path)
            .map_err(|e| format!("Error leyendo proyectos recientes: {}", e))?;
        serde_json::from_str(&content).unwrap_or_default()
    } else {
        Vec::new()
    };

    // Eliminar si ya existe
    projects.retain(|p| p.path != path);

    // Agregar al inicio
    projects.insert(0, RecentProject {
        path,
        title,
        author,
        genre,
        last_opened: chrono::Utc::now().to_rfc3339(),
        kind: kind.unwrap_or_else(|| "novel".to_string()),
    });

    // Mantener solo los últimos 10
    projects.truncate(10);

    let content = serde_json::to_string_pretty(&projects)
        .map_err(|e| format!("Error serializando proyectos recientes: {}", e))?;

    fs::write(&recent_path, content)
        .map_err(|e| format!("Error guardando proyectos recientes: {}", e))?;

    Ok(())
}

// Timeline commands
