//! Migraciones de la base de datos.
//!
//! Cada migracion es idempotente: comprueba si la columna o el formato nuevo
//! ya esta y, si no, lo aplica. Se ejecutan en orden en `initialize_database`.

use rusqlite::{Connection, Result};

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
/// La tabla se recrea porque las columnas nuevas van en medio del CREATE
/// original y SQLite no permite reordenar columnas con `ALTER TABLE`.
pub fn migrate_manuscript_nodes(conn: &Connection) -> Result<()> {
    // Migración 1 → 2: agregar columnas de metadatos a manuscript_nodes
    let has_synopsis: i32 = conn
        .query_row(
            "SELECT COUNT(*) FROM pragma_table_info('manuscript_nodes') WHERE name = 'synopsis';",
            [],
            |row| row.get(0),
        )
        .unwrap_or(0);

    if has_synopsis == 0 {
        // Recrear tabla con las nuevas columnas
        conn.execute(
            "CREATE TABLE manuscript_nodes_new (
                id TEXT PRIMARY KEY,
                parent_id TEXT,
                title TEXT NOT NULL,
                type TEXT CHECK(type IN ('part', 'chapter', 'scene', 'folder')) NOT NULL,
                sort_order INTEGER NOT NULL,
                status TEXT CHECK(status IN ('draft', 'review', 'final')) DEFAULT 'draft',
                color TEXT,
                tags TEXT,
                synopsis TEXT,
                writing_goals TEXT,
                author_notes TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(parent_id) REFERENCES manuscript_nodes(id) ON DELETE CASCADE
            );",
            [],
        )?;

        conn.execute(
            "INSERT INTO manuscript_nodes_new (id, parent_id, title, type, sort_order, status, color, tags, created_at, updated_at)
             SELECT id, parent_id, title, type, sort_order, status, color, tags, created_at, updated_at FROM manuscript_nodes;",
            [],
        )?;

        conn.execute("DROP TABLE manuscript_nodes;", [])?;
        conn.execute("ALTER TABLE manuscript_nodes_new RENAME TO manuscript_nodes;", [])?;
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

                    let layout = "1-col";
                    let created_at = entry.created_at.clone().unwrap_or_else(|| chrono::Utc::now().to_rfc3339());

                    // Insert entry
                    conn.execute(
                        "INSERT INTO universe_entries (id, category_id, entry_type, name, brief_description, layout, created_at, updated_at)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8);",
                        (&entry_id, &category_id, &entry_type, &entry.name, &entry.content, layout, &created_at, &created_at),
                    )
                    .map_err(|e| format!("Error migrando entrada: {}", e))?;

                    // If entry has content, create a rich-text block
                    if !entry.content.is_empty() {
                        let block_id = uuid::Uuid::new_v4().to_string();
                        let block_content = serde_json::json!({
                            "type": "rich-text",
                            "html": entry.content
                        }).to_string();

                        conn.execute(
                            "INSERT INTO universe_blocks (id, entry_id, column_index, block_order, block_type, content, created_at, updated_at)
                             VALUES (?1, ?2, 0, 0, 'rich-text', ?3, ?4, ?5);",
                            (&block_id, &entry_id, &block_content, &created_at, &created_at),
                        )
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
        "INSERT OR IGNORE INTO universe_entry_types (id, name_es, name_en, icon, color)
         VALUES ('plotline', 'Linea narrativa', 'Plotline', 'git-branch', '#22d3ee');",
        [],
    )?;

    conn.execute(
        "INSERT OR IGNORE INTO universe_categories (id, name, description, icon, color, sort_order, created_at, updated_at)
         VALUES ('cat-plotlines', 'Lineas narrativas', 'Tramas que atraviesan la historia', 'git-branch', '#22d3ee', 8, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);",
        [],
    )?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn la_migracion_anade_el_tipo_de_linea_narrativa_sin_duplicar() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute(
            "CREATE TABLE universe_entry_types (
                id TEXT PRIMARY KEY,
                name_es TEXT NOT NULL,
                name_en TEXT NOT NULL,
                icon TEXT NOT NULL,
                color TEXT NOT NULL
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
}
