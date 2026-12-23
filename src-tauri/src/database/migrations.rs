//! Migraciones de la base de datos.
//!
//! Cada migracion es idempotente: comprueba si la columna o el formato nuevo
//! ya esta y, si no, lo aplica. Se ejecutan en orden en `initialize_database`.

use rusqlite::{Connection, Result};
use std::collections::HashMap;

/// Aplica a `project_settings` las columnas que se han ido añadiendo.
///
/// La primera columna (`spell_check_languages`) se anade recreando la tabla,
/// porque en su momento no habia forma de anadirla sin perder datos. Las
/// siguientes si se pueden anadir con `ALTER TABLE`.
pub fn migrate_project_settings(conn: &Connection) -> Result<()> {
    // IMPORTANTE: Hacer la migración ANTES del INSERT
    // Si la tabla existente no tiene la columna spell_check_languages, recrearla
    let column_count: i32 = conn
        .query_row(
            "SELECT COUNT(*) FROM pragma_table_info('project_settings') WHERE name = 'spell_check_languages';",
            [],
            |row| row.get(0),
        )
        .unwrap_or(0);

    if column_count == 0 {
        // La tabla existente no tiene la columna - Recrear
        conn.execute(
            "CREATE TABLE project_settings_new (
                id TEXT PRIMARY KEY,
                theme TEXT NOT NULL DEFAULT 'midnight',
                focus_mode TEXT NOT NULL DEFAULT 'standard',
                auto_save_enabled INTEGER NOT NULL DEFAULT 1,
                auto_save_interval_minutes INTEGER NOT NULL DEFAULT 5,
                language TEXT NOT NULL DEFAULT 'es',
                writing_style TEXT NOT NULL DEFAULT 'creative',
                spell_check_languages TEXT NOT NULL DEFAULT '[\"es\",\"en\"]',
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );",
            [],
        )?;

        // Copiar datos (sin la columna nueva, usará el DEFAULT)
        conn.execute(
            "INSERT INTO project_settings_new (id, theme, focus_mode, auto_save_enabled, auto_save_interval_minutes, language, writing_style, updated_at)
             SELECT id, theme, focus_mode, auto_save_enabled, auto_save_interval_minutes, language, writing_style, updated_at FROM project_settings;",
            [],
        )?;

        conn.execute("DROP TABLE project_settings;", [])?;
        conn.execute("ALTER TABLE project_settings_new RENAME TO project_settings;", [])?;
    }

    // Migración para centered_writing_mode y centered_writing_position
    let centered_column_count: i32 = conn
        .query_row(
            "SELECT COUNT(*) FROM pragma_table_info('project_settings') WHERE name = 'centered_writing_mode';",
            [],
            |row| row.get(0),
        )
        .unwrap_or(0);

    if centered_column_count == 0 {
        conn.execute(
            "ALTER TABLE project_settings ADD COLUMN centered_writing_mode INTEGER NOT NULL DEFAULT 0;",
            [],
        )?;

        conn.execute(
            "ALTER TABLE project_settings ADD COLUMN centered_writing_position INTEGER NOT NULL DEFAULT 50;",
            [],
        )?;
    }

    // Objetivo diario de palabras de la novela (seccion de metricas).
    let goal_column_count: i32 = conn
        .query_row(
            "SELECT COUNT(*) FROM pragma_table_info('project_settings') WHERE name = 'daily_word_goal';",
            [],
            |row| row.get(0),
        )
        .unwrap_or(0);

    if goal_column_count == 0 {
        conn.execute(
            "ALTER TABLE project_settings ADD COLUMN daily_word_goal INTEGER NOT NULL DEFAULT 1000;",
            [],
        )?;
    }

    Ok(())
}

/// Anade a `manuscript_nodes` las columnas de metadatos.
///
/// Las columnas se anaden con `ALTER TABLE` y la tabla no se toca: recrearla
/// borraria el texto de las escenas, el historial de revisiones y las
/// etiquetas, porque esas tablas cuelgan de `manuscript_nodes` con
/// `ON DELETE CASCADE`.
pub fn migrate_manuscript_nodes(conn: &Connection) -> Result<()> {
    for columna in ["synopsis", "writing_goals", "author_notes"] {
        if !has_column(conn, "manuscript_nodes", columna) {
            conn.execute(
                &format!("ALTER TABLE manuscript_nodes ADD COLUMN {} TEXT;", columna),
                [],
            )?;
        }
    }

    Ok(())
}

/// Deja el manuscrito en dos niveles: capitulo y escena.
///
/// Antes el arbol del manuscrito tenia cuatro tipos de nodo: parte, carpeta,
/// capitulo y escena. Ahora solo quedan dos: el capitulo, que cuelga de la
/// raiz, y la escena, que cuelga de un capitulo.
///
/// Los nodos que agrupaban (partes y carpetas) se resuelven de abajo arriba:
///
/// - el que tiene un capitulo debajo se borra y sus hijos suben al hueco que
///   dejaba;
/// - el que no tiene ninguno se convierte en capitulo.
///
/// Asi una carpeta con escenas pasa a ser un capitulo, y una carpeta con
/// capitulos desaparece y deja sus capitulos donde estaba ella.
///
/// La migracion es idempotente: cuando ya no queda ningun nodo que agrupe no
/// hace nada.
pub fn migrate_manuscript_hierarchy(conn: &Connection) -> Result<()> {
    // Todos los nodos con su padre: hace falta el arbol entero para saber que
    // profundidad tiene cada uno y quien se queda con sus hijos.
    let mut stmt = conn.prepare("SELECT id, parent_id, type FROM manuscript_nodes;")?;

    let nodos: Vec<(String, Option<String>, String)> = stmt
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
        .filter_map(|r| r.ok())
        .collect();

    let padre_de: HashMap<&str, Option<&str>> = nodos
        .iter()
        .map(|(id, parent, _)| (id.as_str(), parent.as_deref()))
        .collect();

    // La profundidad de cada nodo: cuantos antepasados tiene.
    let mut profundidad: HashMap<&str, usize> = HashMap::new();
    for (id, _, _) in &nodos {
        let mut actual = id.as_str();
        let mut nivel = 0usize;
        // El limite es una red de seguridad: si el arbol tuviera un ciclo, el
        // recorrido no se repite indefinidamente.
        for _ in 0..64 {
            match padre_de.get(actual).copied().flatten() {
                Some(padre) => {
                    nivel += 1;
                    actual = padre;
                }
                None => break,
            }
        }
        profundidad.insert(id.as_str(), nivel);
    }

    // Los nodos que agrupan, del mas profundo al mas superficial: primero se
    // resuelven los hijos y despues los padres, para que un capitulo que
    // estaba dentro de una carpeta llegue hasta arriba antes de decidir.
    let mut agrupadores: Vec<&(String, Option<String>, String)> = nodos
        .iter()
        .filter(|(_, _, tipo)| tipo == "part" || tipo == "folder")
        .collect();

    agrupadores.sort_by_key(|(id, _, _)| {
        std::cmp::Reverse(profundidad.get(id.as_str()).copied().unwrap_or(0))
    });

    for (id, parent_id, _) in agrupadores {
        let hijos = hijos_de(conn, Some(id.as_str()))?;

        if hijos.iter().any(|(_, tipo, _)| tipo == "chapter") {
            // El nodo agrupaba capitulos: se borra y sus hijos suben a su
            // sitio, en el mismo orden de lectura.
            subir_hijos(conn, id, parent_id.as_deref(), &hijos)?;
            conn.execute("DELETE FROM manuscript_nodes WHERE id = ?1;", [id])?;
        } else {
            // El nodo solo guardaba escenas: pasa a ser un capitulo y se
            // queda con ellas.
            conn.execute(
                "UPDATE manuscript_nodes SET type = 'chapter' WHERE id = ?1;",
                [id],
            )?;
        }
    }

    Ok(())
}

/// Los hijos de un padre, con su tipo y su orden.
fn hijos_de(conn: &Connection, parent_id: Option<&str>) -> Result<Vec<(String, String, i32)>> {
    let mut stmt = conn.prepare(
        "SELECT id, type, sort_order FROM manuscript_nodes
         WHERE parent_id IS ?1 ORDER BY sort_order ASC;",
    )?;

    let filas = stmt
        .query_map([parent_id], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
        .filter_map(|r| r.ok())
        .collect();

    Ok(filas)
}

/// Sube los hijos de un nodo que se va a borrar al sitio que ocupaba.
///
/// Los hijos ocupan el hueco del nodo entre sus hermanos y conservan su orden
/// interno: lo que estaba antes, lo que venia del nodo y lo que estaba
/// despues.
fn subir_hijos(
    conn: &Connection,
    nodo_id: &str,
    parent_id: Option<&str>,
    hijos: &[(String, String, i32)],
) -> Result<()> {
    let hermanos = hijos_de(conn, parent_id)?;

    let orden_nodo = hermanos
        .iter()
        .find(|(id, _, _)| id == nodo_id)
        .map(|(_, _, orden)| *orden)
        .unwrap_or(0);

    let antes: Vec<String> = hermanos
        .iter()
        .filter(|(id, _, orden)| id != nodo_id && *orden < orden_nodo)
        .map(|(id, _, _)| id.clone())
        .collect();

    let despues: Vec<String> = hermanos
        .iter()
        .filter(|(id, _, orden)| id != nodo_id && *orden >= orden_nodo)
        .map(|(id, _, _)| id.clone())
        .collect();

    let mut nueva = antes;
    nueva.extend(hijos.iter().map(|(id, _, _)| id.clone()));
    nueva.extend(despues);

    for (posicion, id) in nueva.iter().enumerate() {
        conn.execute(
            "UPDATE manuscript_nodes SET parent_id = ?1, sort_order = ?2 WHERE id = ?3;",
            (parent_id, (posicion + 1) as i32, id),
        )?;
    }

    Ok(())
}

/// Convierte el universo antiguo (una sola tabla con un JSON) en las tablas
/// nuevas de entradas, bloques y categorias.
///
/// Solo se ejecuta una vez, en la migracion de `user_version` 2 → 3, y solo si
/// las tablas nuevas estan vacias: si ya hay entradas, no se toca nada.
pub fn migrate_legacy_universe_if_needed(conn: &Connection) -> Result<(), String> {
    use serde_json;

    // Check if we already migrated (check if new tables have data)
    let entry_count: i32 = conn
        .query_row("SELECT COUNT(*) FROM universe_entries;", [], |row| row.get(0))
        .unwrap_or(0);

    if entry_count > 0 {
        // Already migrated
        return Ok(());
    }

    // Check if there's legacy data to migrate
    let legacy_data: Option<String> = conn
        .query_row(
            "SELECT data FROM universe_state WHERE id = 'default' LIMIT 1;",
            [],
            |row| row.get(0),
        )
        .ok();

    if let Some(data) = legacy_data {
        if data.is_empty() || data == "[]" {
            return Ok(());
        }

        #[derive(serde::Deserialize)]
        struct LegacyEntry {
            id: String,
            name: String,
            #[serde(rename = "type")]
            entry_type: String,
            // The legacy hierarchy (folder -> entry) is flattened on migration,
            // so the parent reference is parsed but not used.
            #[serde(rename = "parentId")]
            _parent_id: Option<String>,
            content: String,
            #[serde(rename = "createdAt")]
            created_at: Option<String>,
        }

        #[derive(serde::Deserialize)]
        struct LegacyCategory {
            id: String,
            name: String,
            description: String,

            entries: Vec<LegacyEntry>,
        }

        if let Ok(categories) = serde_json::from_str::<Vec<LegacyCategory>>(&data) {
            for (idx, cat) in categories.iter().enumerate() {
                let category_id = cat.id.clone();

                // Insert category
                conn.execute(
                    "INSERT INTO universe_categories (id, name, description, sort_order) VALUES (?1, ?2, ?3, ?4);",
                    (&category_id, &cat.name, &cat.description, idx as i32),
                )
                .map_err(|e| format!("Error migrando categoría: {}", e))?;

                // Map legacy type to new entry type
                let legacy_type_to_entry_type = |t: &str| -> &str {
                    match t {
                        "folder" => "other",
                        "character" | "character_entry" => "character",
                        "location" | "location_entry" => "location",
                        "item" | "item_entry" => "item",
                        "race" => "character",
                        "organization" | "faction_entry" => "faction",
                        "note" => "concept",
                        "research" => "concept",
                        _ => "other",
                    }
                };

                // Create a default category entry type
                let default_entry_type = match cat.name.to_lowercase().as_str() {
                    n if n.contains("personaje") || n.contains("character") => "character",
                    n if n.contains("lugar") || n.contains("location") || n.contains("place") => "location",
                    n if n.contains("objeto") || n.contains("item") || n.contains("object") => "item",
                    n if n.contains("organizac") || n.contains("faction") || n.contains("guild") => "faction",
                    n if n.contains("criatura") || n.contains("creature") || n.contains("monster") => "creature",
                    n if n.contains("reino") || n.contains("kingdom") || n.contains("empire") => "kingdom",
                    n if n.contains("evento") || n.contains("event") => "event",
                    _ => "other",
                };

                for entry in &cat.entries {
                    let entry_id = entry.id.clone();
                    let entry_type = if entry.entry_type == "folder" {
                        "other".to_string()
                    } else if entry.entry_type == "entry" {
                        default_entry_type.to_string()
                    } else {
                        legacy_type_to_entry_type(&entry.entry_type).to_string()
                    };

                    let created_at = entry.created_at.clone().unwrap_or_else(|| chrono::Utc::now().to_rfc3339());

                    // Insert entry
                    conn.execute(
                        "INSERT INTO universe_entries (id, category_id, entry_type, name, brief_description, created_at, updated_at)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7);",
                        (&entry_id, &category_id, &entry_type, &entry.name, &entry.content, &created_at, &created_at),
                    )
                    .map_err(|e| format!("Error migrando entrada: {}", e))?;

                    // If entry has content, create a rich-text block
                    if !entry.content.is_empty() {
                        let block_id = uuid::Uuid::new_v4().to_string();
                        let block_content = serde_json::json!({
                            "type": "rich-text",
                            "html": entry.content
                        }).to_string();

                        insert_block(conn, &block_id, &entry_id, &block_content, &created_at)
                            .map_err(|e| format!("Error migrando bloque: {}", e))?;
                    }
                }
            }
        }
    }

    Ok(())
}

/// Anade el tipo de entrada y la categoria de las lineas narrativas.
///
/// El tipo se siembra junto con el resto (`seed_entry_types`), pero esa siembra
/// solo corre cuando la tabla esta vacia: los proyectos que ya existen se
/// quedan sin el tipo. Esta migracion lo anade a los que falten, y es
/// idempotente porque el `INSERT OR IGNORE` no duplica lo que ya esta.
pub fn migrate_plotline_entries(conn: &Connection) -> Result<()> {
    conn.execute(
        "INSERT OR IGNORE INTO universe_entry_types (id, name_es, name_en, icon, color, detect_mentions)
         VALUES ('plotline', 'Linea narrativa', 'Plotline', 'git-branch', '#22d3ee', 0);",
        [],
    )?;

    conn.execute(
        "INSERT OR IGNORE INTO universe_categories (id, name, description, icon, color, sort_order, created_at, updated_at)
         VALUES ('cat-plotlines', 'Lineas narrativas', 'Tramas que atraviesan la historia', 'git-branch', '#22d3ee', 8, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);",
        [],
    )?;

    Ok(())
}

/// Dice si una tabla tiene una columna.
fn has_column(conn: &Connection, tabla: &str, columna: &str) -> bool {
    conn.query_row(
        &format!(
            "SELECT COUNT(*) FROM pragma_table_info('{}') WHERE name = '{}';",
            tabla, columna
        ),
        [],
        |row| row.get::<_, i32>(0),
    )
    .unwrap_or(0)
        > 0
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

/// Una las apariciones de las tres tablas antiguas en una sola.
///
/// Los personajes, los lugares y las lineas narrativas se guardaban en tablas
/// separadas y con reglas de coincidencia distintas: el corkboard leia unas y
/// el Lore Master calculaba las suyas. A partir de aqui las apariciones viven
/// todas en `entity_appearances`, y la columna `kind` dice de donde sale cada
/// una: `mention` (deducida del texto), `manual` (marcada por la autora) o
/// `excluded` (la autora la ha quitado).
///
/// La copia solo trae las filas cuya entidad y cuya escena siguen existiendo:
/// una fila huerfana no puede violate las claves foraneas de la tabla nueva.
///
/// Devuelve si ha copiado algo, para que quien llame sepa si tiene que
/// recalcular las apariciones con las reglas nuevas.
pub fn migrate_entity_appearances(conn: &Connection) -> Result<bool> {
    // Los alias de una entidad: otras formas de escribir su nombre.
    if !has_column(conn, "universe_entries", "aliases") {
        conn.execute(
            "ALTER TABLE universe_entries ADD COLUMN aliases TEXT DEFAULT '[]';",
            [],
        )?;
    }

    // Que tipos de entidad se buscan en el texto de las escenas.
    if !has_column(conn, "universe_entry_types", "detect_mentions") {
        conn.execute(
            "ALTER TABLE universe_entry_types ADD COLUMN detect_mentions INTEGER NOT NULL DEFAULT 1;",
            [],
        )?;
    }

    // Las lineas narrativas no se deducen del texto: a que trama pertenece una
    // escena lo decide la autora, no lo que se menciona en ella.
    conn.execute(
        "UPDATE universe_entry_types SET detect_mentions = 0 WHERE id = 'plotline';",
        [],
    )?;

    let mut copiadas = false;

    if table_exists(conn, "character_appearances") {
        let cambios = conn
            .execute(
                "INSERT OR IGNORE INTO entity_appearances (id, entity_id, scene_id, kind, updated_at)
                 SELECT a.id, a.character_id, a.scene_id, 'mention', a.updated_at
                 FROM character_appearances a
                 JOIN universe_entries e ON e.id = a.character_id
                 JOIN manuscript_nodes n ON n.id = a.scene_id;",
                [],
            )?;
        copiadas = copiadas || cambios > 0;
    }

    if table_exists(conn, "location_appearances") {
        let cambios = conn
            .execute(
                "INSERT OR IGNORE INTO entity_appearances (id, entity_id, scene_id, kind, updated_at)
                 SELECT a.id, a.location_id, a.scene_id, 'mention', a.updated_at
                 FROM location_appearances a
                 JOIN universe_entries e ON e.id = a.location_id
                 JOIN manuscript_nodes n ON n.id = a.scene_id;",
                [],
            )?;
        copiadas = copiadas || cambios > 0;
    }

    if table_exists(conn, "scene_plotlines") {
        let cambios = conn
            .execute(
                "INSERT OR IGNORE INTO entity_appearances (id, entity_id, scene_id, kind, updated_at)
                 SELECT a.plotline_id || '|' || a.scene_id, a.plotline_id, a.scene_id, 'manual', a.updated_at
                 FROM scene_plotlines a
                 JOIN universe_entries e ON e.id = a.plotline_id
                 JOIN manuscript_nodes n ON n.id = a.scene_id;",
                [],
            )?;
        copiadas = copiadas || cambios > 0;
    }

    // Las tablas antiguas ya no las usa nadie.
    for tabla in [
        "character_appearances",
        "location_appearances",
        "scene_plotlines",
    ] {
        conn.execute(&format!("DROP TABLE IF EXISTS {};", tabla), [])?;
    }

    Ok(copiadas)
}

/// Convierte las columnas de los bloques en un orden global y un ancho.
///
/// Antes de la version 6 los bloques de una entrada se repartian en columnas:
/// cada bloque tenia su `column_index` y su `block_order` dentro de la
/// columna. Ahora la entrada tiene una sola lista: `block_order` es el orden
/// global y `width` el ancho que ocupa el bloque ('full', 'half' o 'third').
///
/// El orden se conserva: los bloques se intercalan por filas, que es como se
/// leian antes, y el ancho sale del diseno que tenia la entrada: una columna
/// (todo el ancho), dos columnas (la mitad) o tres (un tercio).
pub fn migrate_block_widths(conn: &Connection) -> Result<()> {
    // El ancho del bloque.
    if !has_column(conn, "universe_blocks", "width") {
        conn.execute(
            "ALTER TABLE universe_blocks ADD COLUMN width TEXT NOT NULL DEFAULT 'full';",
            [],
        )?;
    }

    let con_columnas = has_column(conn, "universe_blocks", "column_index");
    let con_diseno = has_column(conn, "universe_entries", "layout");

    // La base ya esta al dia: no hay nada que convertir y los bloques se
    // dejan como estan.
    //
    // Sin esta vuelta, cada vez que se abria la novela se volvia a imponer el
    // ancho del diseno viejo a todos sus bloques y el que habia elegido el
    // usuario se perdia. Y al reescribir tambien el orden, se perdia lo que
    // se hubiera movido.
    if !con_columnas && !con_diseno {
        return Ok(());
    }

    // El diseno de cada entrada: decide el ancho de sus bloques.
    let disenos: std::collections::HashMap<String, String> = if con_diseno {
        let mut stmt = conn
            .prepare("SELECT id, COALESCE(layout, '1-col') FROM universe_entries;")?;
        let pares: Vec<(String, String)> = stmt
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
            .filter_map(|r| r.ok())
            .collect();
        pares.into_iter().collect()
    } else {
        std::collections::HashMap::new()
    };

    let mut stmt = conn.prepare("SELECT id FROM universe_entries;")?;
    let entradas: Vec<String> = stmt
        .query_map([], |row| row.get(0))?
        .filter_map(|r| r.ok())
        .collect();

    for entry_id in entradas {
        let ancho = match disenos.get(&entry_id).map(|d| d.as_str()) {
            Some("2-col") => "half",
            Some("3-col") => "third",
            _ => "full",
        };

        // Los bloques de la entrada, con su columna y su orden.
        let bloques: Vec<(String, i32)> = if con_columnas {
            let mut stmt = conn.prepare(
                "SELECT id, column_index FROM universe_blocks WHERE entry_id = ?1 ORDER BY block_order ASC, column_index ASC;",
            )?;
            let filas: Vec<(String, i32)> = stmt
                .query_map([&entry_id], |row| Ok((row.get(0)?, row.get(1)?)))?
                .filter_map(|r| r.ok())
                .collect();
            filas
        } else {
            let mut stmt = conn.prepare(
                "SELECT id, 0 FROM universe_blocks WHERE entry_id = ?1 ORDER BY block_order ASC;",
            )?;
            let filas: Vec<(String, i32)> = stmt
                .query_map([&entry_id], |row| Ok((row.get(0)?, row.get(1)?)))?
                .filter_map(|r| r.ok())
                .collect();
            filas
        };

        if bloques.is_empty() {
            continue;
        }

        // Se agrupan por columna y se intercalan por filas: asi cada bloque
        // sigue donde estaba y la lista nueva mantiene el orden de lectura.
        let mut columnas: Vec<(i32, Vec<String>)> = Vec::new();
        for (id, columna) in bloques {
            match columnas.iter_mut().find(|(c, _)| *c == columna) {
                Some((_, ids)) => ids.push(id),
                None => columnas.push((columna, vec![id])),
            }
        }

        let filas = columnas.iter().map(|(_, ids)| ids.len()).max().unwrap_or(0);
        let mut orden: Vec<String> = Vec::with_capacity(filas * columnas.len());
        for fila in 0..filas {
            for (_, ids) in &columnas {
                if let Some(id) = ids.get(fila) {
                    orden.push(id.clone());
                }
            }
        }

        for (posicion, id) in orden.iter().enumerate() {
            conn.execute(
                "UPDATE universe_blocks SET block_order = ?1, width = ?2 WHERE id = ?3;",
                (posicion as i32, ancho, id),
            )?;
        }
    }

    // Las columnas ya no existen: se borran.
    if con_columnas {
        conn.execute("ALTER TABLE universe_blocks DROP COLUMN column_index;", [])?;
    }
    if con_diseno {
        conn.execute("ALTER TABLE universe_entries DROP COLUMN layout;", [])?;
    }

    Ok(())
}

/// Anade el titulo a los bloques de las fichas.
///
/// Desde la version 9 cada bloque puede tener un titulo propio: lo que
/// aparece encima de su contenido, para que una ficha larga se pueda leer por
/// apartados. Los bloques que ya existian se quedan sin titulo: no se
/// inventa uno, lo pone la autora.
pub fn migrate_block_titles(conn: &Connection) -> Result<()> {
    if !has_column(conn, "universe_blocks", "title") {
        conn.execute("ALTER TABLE universe_blocks ADD COLUMN title TEXT;", [])?;
    }

    Ok(())
}

/// Dice si una tabla tiene alguna clave foranea que apunte a otra tabla.
///
/// Lo pregunta a SQLite con `PRAGMA foreign_key_list`: la tercera columna de
/// cada fila es el nombre de la tabla de destino.
fn apunta_a(conn: &Connection, tabla: &str, destino: &str) -> bool {
    let mut stmt = match conn.prepare(&format!("PRAGMA foreign_key_list('{}');", tabla)) {
        Ok(s) => s,
        Err(_) => return false,
    };

    let destinos: Vec<String> = match stmt.query_map([], |row| row.get(2)) {
        Ok(filas) => filas.filter_map(|r| r.ok()).collect(),
        Err(_) => return false,
    };

    destinos.iter().any(|d| d == destino)
}

/// Suelta las claves foraneas que cruzan dos bases de datos.
///
/// Desde la version 8 las sagas comparten el universo: las entidades, la linea
/// temporal y los calendarios de una saga viven en el archivo de la saga, y las
/// escenas de cada novela en el archivo de la novela. Una clave foranea no
/// puede cruzar dos bases de datos, asi que las dos que lo hacen se quitan:
///
/// - `entity_appearances.entity_id` apuntaba a `universe_entries`.
/// - `timeline_events.scene_id` apuntaba a `manuscript_nodes`.
///
/// Los datos se conservan: solo cambia la regla que los vigila. Las lecturas
/// descartan lo que apunta a algo que ya no existe.
pub fn migrate_shared_universe_links(conn: &Connection) -> Result<()> {
    // Las claves foraneas se desactivan mientras se recrean las tablas: si no,
    // SQLite no deja cambiar el esquema de una tabla que ya tiene filas.
    conn.execute("PRAGMA foreign_keys = OFF;", [])?;

    if apunta_a(conn, "entity_appearances", "universe_entries") {
        conn.execute(
            "CREATE TABLE entity_appearances_new (
                id TEXT PRIMARY KEY,
                entity_id TEXT NOT NULL,
                scene_id TEXT NOT NULL,
                kind TEXT NOT NULL DEFAULT 'mention',
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(entity_id, scene_id),
                FOREIGN KEY(scene_id) REFERENCES manuscript_nodes(id) ON DELETE CASCADE
            );",
            [],
        )?;
        conn.execute(
            "INSERT INTO entity_appearances_new (id, entity_id, scene_id, kind, updated_at)
             SELECT id, entity_id, scene_id, kind, updated_at FROM entity_appearances;",
            [],
        )?;
        conn.execute("DROP TABLE entity_appearances;", [])?;
        conn.execute(
            "ALTER TABLE entity_appearances_new RENAME TO entity_appearances;",
            [],
        )?;
    }

    if apunta_a(conn, "timeline_events", "manuscript_nodes") {
        conn.execute(
            "CREATE TABLE timeline_events_new (
                id TEXT PRIMARY KEY,
                scene_id TEXT,
                calendar_id TEXT,
                year INTEGER NOT NULL,
                month INTEGER NOT NULL,
                day INTEGER NOT NULL,
                hour INTEGER DEFAULT 0,
                minute INTEGER DEFAULT 0,
                title TEXT NOT NULL,
                description TEXT,
                FOREIGN KEY(calendar_id) REFERENCES custom_calendars(id) ON DELETE SET NULL
            );",
            [],
        )?;
        conn.execute(
            "INSERT INTO timeline_events_new (id, scene_id, calendar_id, year, month, day, hour, minute, title, description)
             SELECT id, scene_id, calendar_id, year, month, day, hour, minute, title, description FROM timeline_events;",
            [],
        )?;
        conn.execute("DROP TABLE timeline_events;", [])?;
        conn.execute("ALTER TABLE timeline_events_new RENAME TO timeline_events;", [])?;
    }

    conn.execute("PRAGMA foreign_keys = ON;", [])?;

    Ok(())
}

/// Inserta un bloque en una entrada.
///
/// La columna `column_index` desaparece en la version 6, pero los proyectos
/// antiguos la todavia tienen: se comprueba antes de escribir.
fn insert_block(
    conn: &Connection,
    id: &str,
    entry_id: &str,
    content: &str,
    now: &str,
) -> Result<()> {
    if has_column(conn, "universe_blocks", "column_index") {
        conn.execute(
            "INSERT INTO universe_blocks (id, entry_id, column_index, block_order, block_type, content, created_at, updated_at)
             VALUES (?1, ?2, 0, 0, 'rich-text', ?3, ?4, ?5);",
            (id, entry_id, content, now, now),
        )?;
    } else {
        conn.execute(
            "INSERT INTO universe_blocks (id, entry_id, block_order, block_type, content, created_at, updated_at)
             VALUES (?1, ?2, 0, 'rich-text', ?3, ?4, ?5);",
            (id, entry_id, content, now, now),
        )?;
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Un proyecto con el esquema viejo: las apariciones en tres tablas.
    fn proyecto_viejo() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        crate::database::create_schema(&conn).unwrap();
        crate::database::seed_entry_types(&conn).unwrap();
        crate::database::seed_categories(&conn).unwrap();
        crate::database::migrate_plotline_entries(&conn).unwrap();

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

        conn
    }

    #[test]
    fn las_apariciones_viejas_se_mueven_a_la_tabla_nueva() {
        let conn = proyecto_viejo();

        let copiadas = migrate_entity_appearances(&conn).unwrap();
        assert!(copiadas, "la migracion tiene que avisar de que copio datos");

        let tipos: Vec<(String, String)> = {
            let mut stmt = conn
                .prepare("SELECT entity_id, kind FROM entity_appearances ORDER BY entity_id;")
                .unwrap();
            stmt.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
                .unwrap()
                .filter_map(|r| r.ok())
                .collect()
        };

        assert_eq!(
            tipos,
            vec![
                ("ciudad".to_string(), "mention".to_string()),
                ("serena".to_string(), "mention".to_string()),
                ("trama".to_string(), "manual".to_string()),
            ]
        );
    }

    #[test]
    fn las_tablas_viejas_desaparecen() {
        let conn = proyecto_viejo();
        migrate_entity_appearances(&conn).unwrap();

        for tabla in [
            "character_appearances",
            "location_appearances",
            "scene_plotlines",
        ] {
            let existe: i32 = conn
                .query_row(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1;",
                    [tabla],
                    |row| row.get(0),
                )
                .unwrap();
            assert_eq!(existe, 0, "la tabla {} sigue existiendo", tabla);
        }
    }

    #[test]
    fn la_migracion_es_idempotente() {
        let conn = proyecto_viejo();

        assert!(migrate_entity_appearances(&conn).unwrap());
        // La segunda vez ya no hay nada que copiar.
        assert!(!migrate_entity_appearances(&conn).unwrap());

        let total: i32 = conn
            .query_row("SELECT COUNT(*) FROM entity_appearances;", [], |row| row.get(0))
            .unwrap();
        assert_eq!(total, 3);
    }

    #[test]
    fn las_lineas_narrativas_no_se_buscan_en_el_texto() {
        let conn = Connection::open_in_memory().unwrap();
        crate::database::create_schema(&conn).unwrap();
        conn.execute(
            "INSERT INTO universe_entry_types (id, name_es, name_en, icon, color, detect_mentions)
             VALUES ('plotline', 'Linea narrativa', 'Plotline', 'git-branch', '#22d3ee', 1);",
            [],
        )
        .unwrap();

        migrate_entity_appearances(&conn).unwrap();

        let detecta: i32 = conn
            .query_row(
                "SELECT detect_mentions FROM universe_entry_types WHERE id = 'plotline';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(detecta, 0);
    }

    #[test]
    fn la_migracion_anade_el_tipo_de_linea_narrativa_sin_duplicar() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute(
            "CREATE TABLE universe_entry_types (
                id TEXT PRIMARY KEY,
                name_es TEXT NOT NULL,
                name_en TEXT NOT NULL,
                icon TEXT NOT NULL,
                color TEXT NOT NULL,
                detect_mentions INTEGER NOT NULL DEFAULT 1
            );",
            [],
        )
        .unwrap();
        conn.execute(
            "CREATE TABLE universe_categories (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT,
                icon TEXT,\
                color TEXT,
                sort_order INTEGER DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );",
            [],
        )
        .unwrap();

        migrate_plotline_entries(&conn).unwrap();
        migrate_plotline_entries(&conn).unwrap();

        let tipos: i32 = conn
            .query_row(
                "SELECT COUNT(*) FROM universe_entry_types WHERE id = 'plotline';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let categorias: i32 = conn
            .query_row(
                "SELECT COUNT(*) FROM universe_categories WHERE id = 'cat-plotlines';",
                [],
                |row| row.get(0),
            )
            .unwrap();

        assert_eq!(tipos, 1);
        assert_eq!(categorias, 1);
    }

    /// Un proyecto con el esquema de las columnas: la entrada tiene su diseno
    /// y los bloques su columna.
    fn proyecto_con_columnas() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        crate::database::create_schema(&conn).unwrap();
        crate::database::seed_entry_types(&conn).unwrap();
        crate::database::seed_categories(&conn).unwrap();

        // La tabla de bloques, como estaba antes.
        conn.execute("DROP TABLE universe_blocks;", []).unwrap();
        conn.execute(
            "CREATE TABLE universe_blocks (
                id TEXT PRIMARY KEY,
                entry_id TEXT NOT NULL,
                column_index INTEGER NOT NULL,
                block_order INTEGER NOT NULL,
                block_type TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (entry_id) REFERENCES universe_entries(id) ON DELETE CASCADE
            );",
            [],
        )
        .unwrap();

        // Y el diseno de la entrada.
        conn.execute(
            "ALTER TABLE universe_entries ADD COLUMN layout TEXT DEFAULT '1-col';",
            [],
        )
        .unwrap();

        conn
    }

    /// Los ids de los bloques de la entrada, en el orden en que quedan.
    fn orden_de_bloques(conn: &Connection, entry_id: &str) -> Vec<String> {
        let mut stmt = conn
            .prepare(
                "SELECT id FROM universe_blocks WHERE entry_id = ?1 ORDER BY block_order ASC;",
            )
            .unwrap();
        let ids: Vec<String> = stmt
            .query_map([entry_id], |row| row.get(0))
            .unwrap()
            .filter_map(|r| r.ok())
            .collect();
        ids
    }

    #[test]
    fn los_bloques_pasan_a_un_orden_global() {
        let conn = proyecto_con_columnas();
        conn.execute(
            "INSERT INTO universe_entries (id, category_id, entry_type, name, layout) VALUES
                ('e1', 'cat-characters', 'character', 'Serena', '2-col');",
            [],
        )
        .unwrap();
        // Dos columnas: la primera con dos bloques y la segunda con uno.
        conn.execute(
            "INSERT INTO universe_blocks (id, entry_id, column_index, block_order, block_type, content) VALUES
                ('a0', 'e1', 0, 0, 'rich-text', '{}'),
                ('a1', 'e1', 0, 1, 'rich-text', '{}'),
                ('b0', 'e1', 1, 0, 'rich-text', '{}');",
            [],
        )
        .unwrap();

        migrate_block_widths(&conn).unwrap();

        // El orden es por filas, como se leia antes: las columnas se alternan.
        assert_eq!(
            orden_de_bloques(&conn, "e1"),
            vec!["a0".to_string(), "b0".to_string(), "a1".to_string()]
        );
    }

    #[test]
    fn el_ancho_sale_del_diseno_de_la_entrada() {
        let conn = proyecto_con_columnas();
        conn.execute(
            "INSERT INTO universe_entries (id, category_id, entry_type, name, layout) VALUES
                ('e1', 'cat-characters', 'character', 'Serena', '2-col'),
                ('e2', 'cat-locations', 'location', 'La Ciudad', '1-col'),
                ('e3', 'cat-items', 'item', 'La Espada', '3-col');",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO universe_blocks (id, entry_id, column_index, block_order, block_type, content) VALUES
                ('a0', 'e1', 0, 0, 'rich-text', '{}'),
                ('b0', 'e2', 0, 0, 'rich-text', '{}'),
                ('c0', 'e3', 0, 0, 'rich-text', '{}');",
            [],
        )
        .unwrap();

        migrate_block_widths(&conn).unwrap();

        let ancho: String = conn
            .query_row(
                "SELECT width FROM universe_blocks WHERE id = 'a0';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(ancho, "half");

        let ancho: String = conn
            .query_row(
                "SELECT width FROM universe_blocks WHERE id = 'b0';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(ancho, "full");

        let ancho: String = conn
            .query_row(
                "SELECT width FROM universe_blocks WHERE id = 'c0';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(ancho, "third");
    }

    #[test]
    fn las_columnas_desaparecen() {
        let conn = proyecto_con_columnas();
        conn.execute(
            "INSERT INTO universe_entries (id, category_id, entry_type, name, layout) VALUES
                ('e1', 'cat-characters', 'character', 'Serena', '2-col');",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO universe_blocks (id, entry_id, column_index, block_order, block_type, content) VALUES
                ('a0', 'e1', 0, 0, 'rich-text', '{}');",
            [],
        )
        .unwrap();

        migrate_block_widths(&conn).unwrap();

        assert!(!has_column(&conn, "universe_blocks", "column_index"));
        assert!(!has_column(&conn, "universe_entries", "layout"));
        assert!(has_column(&conn, "universe_blocks", "width"));
    }

    #[test]
    fn la_migracion_de_bloques_es_idempotente() {
        let conn = proyecto_con_columnas();
        conn.execute(
            "INSERT INTO universe_entries (id, category_id, entry_type, name, layout) VALUES
                ('e1', 'cat-characters', 'character', 'Serena', '2-col');",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO universe_blocks (id, entry_id, column_index, block_order, block_type, content) VALUES
                ('a0', 'e1', 0, 0, 'rich-text', '{}'),
                ('b0', 'e1', 1, 0, 'rich-text', '{}');",
            [],
        )
        .unwrap();

        migrate_block_widths(&conn).unwrap();
        migrate_block_widths(&conn).unwrap();

        assert_eq!(
            orden_de_bloques(&conn, "e1"),
            vec!["a0".to_string(), "b0".to_string()]
        );
        let total: i32 = conn
            .query_row("SELECT COUNT(*) FROM universe_blocks;", [], |row| row.get(0))
            .unwrap();
        assert_eq!(total, 2);
    }

    /// La migracion no puede tocar una base que ya esta al dia.
    ///
    /// Se ejecutaba cada vez que se abria la novela y le imponia a todos sus
    /// bloques el ancho del diseno viejo: el ancho que la autora habia
    /// elegido se perdia al volver a abrir el proyecto.
    #[test]
    fn una_base_ya_migrada_no_toca_sus_anchos_ni_su_orden() {
        let conn = Connection::open_in_memory().unwrap();
        crate::database::initialize_database_with_universe(&conn, &conn).unwrap();

        conn.execute(
            "INSERT INTO universe_categories (id, name, sort_order) VALUES ('cat-1', 'Lugares', 0);",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO universe_entries (id, category_id, entry_type, name)
             VALUES ('e1', 'cat-1', 'location', 'Oakhaven');",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO universe_blocks (id, entry_id, block_order, block_type, content, width) VALUES
                ('b0', 'e1', 0, 'rich-text', '{}', 'half'),
                ('b1', 'e1', 1, 'divider', '{}', 'third');",
            [],
        )
        .unwrap();

        migrate_block_widths(&conn).unwrap();

        let mut stmt = conn
            .prepare("SELECT id, width FROM universe_blocks WHERE entry_id = 'e1' ORDER BY block_order;")
            .unwrap();
        let bloques: Vec<(String, String)> = stmt
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .unwrap()
            .filter_map(|r| r.ok())
            .collect();
        stmt.finalize().unwrap();

        assert_eq!(
            bloques,
            vec![("b0".to_string(), "half".to_string()), ("b1".to_string(), "third".to_string())],
            "los anchos que se eligieron se quedan"
        );
    }

    /// Abrir el proyecto no puede cambiar el ancho de sus bloques.
    ///
    /// Esto es lo que pasaba: la migracion de anchos corria en cada apertura y
    /// dejaba todos los bloques en ancho completo, asi que el ancho elegido se
    /// perdia al salir y volver a entrar en la novela.
    #[test]
    fn abrir_el_proyecto_no_cambia_el_ancho_de_los_bloques() {
        let conn = Connection::open_in_memory().unwrap();
        crate::database::initialize_database_with_universe(&conn, &conn).unwrap();

        conn.execute(
            "INSERT INTO universe_categories (id, name, sort_order) VALUES ('cat-1', 'Lugares', 0);",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO universe_entries (id, category_id, entry_type, name)
             VALUES ('e1', 'cat-1', 'location', 'Oakhaven');",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO universe_blocks (id, entry_id, block_order, block_type, content, width) VALUES
                ('b0', 'e1', 0, 'rich-text', '{}', 'half'),
                ('b1', 'e1', 1, 'divider', '{}', 'third');",
            [],
        )
        .unwrap();

        // El proyecto se vuelve a abrir.
        crate::database::initialize_database_with_universe(&conn, &conn).unwrap();

        let anchos: Vec<String> = conn
            .prepare("SELECT width FROM universe_blocks WHERE entry_id = 'e1' ORDER BY block_order;")
            .unwrap()
            .query_map([], |row| row.get::<_, String>(0))
            .unwrap()
            .filter_map(|r| r.ok())
            .collect();

        assert_eq!(anchos, vec!["half".to_string(), "third".to_string()]);
    }

    // ─── El manuscrito en dos niveles ─────────────────────────────────────────

    /// Una conexion con el esquema del proyecto, para meter nodos.
    fn proyecto() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        crate::database::create_schema(&conn).unwrap();
        conn
    }

    /// Inserta un nodo del manuscrito.
    fn nodo(conn: &Connection, id: &str, parent: Option<&str>, tipo: &str, orden: i32) {
        conn.execute(
            "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order)
             VALUES (?1, ?2, ?1, ?3, ?4);",
            rusqlite::params![id, parent, tipo, orden],
        )
        .unwrap();
    }

    /// El tipo de un nodo.
    fn tipo_de(conn: &Connection, id: &str) -> Option<String> {
        conn.query_row(
            "SELECT type FROM manuscript_nodes WHERE id = ?1;",
            [id],
            |row| row.get(0),
        )
        .ok()
    }

    /// El padre de un nodo.
    fn padre_de(conn: &Connection, id: &str) -> Option<Option<String>> {
        conn.query_row(
            "SELECT parent_id FROM manuscript_nodes WHERE id = ?1;",
            [id],
            |row| row.get(0),
        )
        .ok()
    }

    #[test]
    fn una_carpeta_con_escenas_pasa_a_ser_un_capitulo() {
        let conn = proyecto();
        nodo(&conn, "carpeta", None, "folder", 1);
        nodo(&conn, "escena-1", Some("carpeta"), "scene", 1);
        nodo(&conn, "escena-2", Some("carpeta"), "scene", 2);

        migrate_manuscript_hierarchy(&conn).unwrap();

        assert_eq!(tipo_de(&conn, "carpeta").as_deref(), Some("chapter"));
        // Las escenas se quedan donde estaban.
        assert_eq!(padre_de(&conn, "escena-1").flatten().as_deref(), Some("carpeta"));
        assert_eq!(padre_de(&conn, "escena-2").flatten().as_deref(), Some("carpeta"));
    }

    #[test]
    fn una_carpeta_con_capitulos_se_borra_y_los_capitulos_suben() {
        let conn = proyecto();
        nodo(&conn, "capitulo-1", None, "chapter", 1);
        nodo(&conn, "carpeta", None, "folder", 2);
        nodo(&conn, "capitulo-2", Some("carpeta"), "chapter", 1);
        nodo(&conn, "escena", Some("capitulo-2"), "scene", 1);

        migrate_manuscript_hierarchy(&conn).unwrap();

        // La carpeta ya no esta.
        assert_eq!(tipo_de(&conn, "carpeta"), None);
        // El capitulo que tenia debajo esta en la raiz, donde estaba la carpeta.
        assert_eq!(padre_de(&conn, "capitulo-2").flatten(), None);
        // Y la escena sigue en su capitulo.
        assert_eq!(
            padre_de(&conn, "escena").flatten().as_deref(),
            Some("capitulo-2")
        );
        // El capitulo de antes conserva su sitio: va el primero.
        let orden: i32 = conn
            .query_row(
                "SELECT sort_order FROM manuscript_nodes WHERE id = 'capitulo-1';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(orden, 1);
        let orden: i32 = conn
            .query_row(
                "SELECT sort_order FROM manuscript_nodes WHERE id = 'capitulo-2';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(orden, 2);
    }

    #[test]
    fn una_carpeta_con_escenas_y_capitulos_se_borra_y_todo_sube() {
        let conn = proyecto();
        nodo(&conn, "carpeta", None, "folder", 1);
        nodo(&conn, "escena-suelta", Some("carpeta"), "scene", 1);
        nodo(&conn, "capitulo", Some("carpeta"), "chapter", 2);

        migrate_manuscript_hierarchy(&conn).unwrap();

        assert_eq!(tipo_de(&conn, "carpeta"), None);
        assert_eq!(padre_de(&conn, "escena-suelta").flatten(), None);
        assert_eq!(padre_de(&conn, "capitulo").flatten(), None);
    }

    #[test]
    fn una_carpeta_dentro_de_otra_deja_un_solo_capitulo() {
        let conn = proyecto();
        nodo(&conn, "carpeta-grande", None, "folder", 1);
        nodo(&conn, "carpeta-pequena", Some("carpeta-grande"), "folder", 1);
        nodo(&conn, "escena", Some("carpeta-pequena"), "scene", 1);

        migrate_manuscript_hierarchy(&conn).unwrap();

        // Las dos carpetas se han resuelto en un solo capitulo.
        assert_eq!(tipo_de(&conn, "carpeta-grande"), None);
        assert_eq!(tipo_de(&conn, "carpeta-pequena").as_deref(), Some("chapter"));
        assert_eq!(
            padre_de(&conn, "escena").flatten().as_deref(),
            Some("carpeta-pequena")
        );
        assert_eq!(padre_de(&conn, "carpeta-pequena").flatten(), None);
    }

    #[test]
    fn una_parte_con_capitulos_se_borra() {
        let conn = proyecto();
        nodo(&conn, "acto", None, "part", 1);
        nodo(&conn, "capitulo", Some("acto"), "chapter", 1);
        nodo(&conn, "escena", Some("capitulo"), "scene", 1);

        migrate_manuscript_hierarchy(&conn).unwrap();

        assert_eq!(tipo_de(&conn, "acto"), None);
        assert_eq!(padre_de(&conn, "capitulo").flatten(), None);
        assert_eq!(
            padre_de(&conn, "escena").flatten().as_deref(),
            Some("capitulo")
        );
    }

    #[test]
    fn una_parte_con_escenas_pasa_a_ser_un_capitulo() {
        let conn = proyecto();
        nodo(&conn, "acto", None, "part", 1);
        nodo(&conn, "escena", Some("acto"), "scene", 1);

        migrate_manuscript_hierarchy(&conn).unwrap();

        assert_eq!(tipo_de(&conn, "acto").as_deref(), Some("chapter"));
        assert_eq!(padre_de(&conn, "escena").flatten().as_deref(), Some("acto"));
    }

    #[test]
    fn el_texto_de_las_escenas_no_se_pierde() {
        let conn = proyecto();
        nodo(&conn, "carpeta", None, "folder", 1);
        nodo(&conn, "escena", Some("carpeta"), "scene", 1);
        conn.execute(
            "INSERT INTO scene_contents (node_id, content, plain_text)
             VALUES ('escena', '<p>El viento.</p>', 'El viento.');",
            [],
        )
        .unwrap();

        migrate_manuscript_hierarchy(&conn).unwrap();

        let texto: String = conn
            .query_row(
                "SELECT plain_text FROM scene_contents WHERE node_id = 'escena';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(texto, "El viento.");
    }

    #[test]
    fn la_migracion_del_arbol_es_idempotente() {
        let conn = proyecto();
        nodo(&conn, "carpeta", None, "folder", 1);
        nodo(&conn, "capitulo", Some("carpeta"), "chapter", 1);
        nodo(&conn, "escena", Some("capitulo"), "scene", 1);

        migrate_manuscript_hierarchy(&conn).unwrap();
        migrate_manuscript_hierarchy(&conn).unwrap();

        let total: i32 = conn
            .query_row("SELECT COUNT(*) FROM manuscript_nodes;", [], |row| row.get(0))
            .unwrap();
        assert_eq!(total, 2);
        assert_eq!(tipo_de(&conn, "capitulo").as_deref(), Some("chapter"));
    }
}
