//! Base de datos del proyecto.
//!
//! La base de datos de un proyecto es un unico archivo SQLite (`.aer`) que
//! guarda el manuscrito, el universo y los ajustes. Este modulo se ocupa de
//! dejarla en condiciones: crea el esquema, aplica las migraciones pendientes
//! e inserta los datos iniciales.

mod migrations;
mod schema;
mod seed;

use rusqlite::{Connection, Result};

pub use migrations::{
    migrate_block_widths, migrate_entity_appearances, migrate_legacy_universe_if_needed,
    migrate_manuscript_nodes, migrate_plotline_entries, migrate_project_settings,
};
pub use schema::create_schema;
pub use seed::{seed_categories, seed_entry_types};

/// La version del esquema de la base de datos de un proyecto.
///
/// Cuando cambia, hay que subirla y avisar al usuario de lo que va a cambiar
/// antes de abrir su novela: el modal de migracion lee esta version para saber
/// si el proyecto necesita algo.
pub const USER_VERSION: i32 = 6;

/// Prepara la base de datos de un recien creado proyecto.
///
/// El orden importa: primero el esquema, despues las migraciones de las
/// columnas que se anaden a tablas ya existentes, despues la fila de ajustes
/// por defecto y por ultimo los datos iniciales del universo.
pub fn initialize_database(conn: &Connection) -> Result<()> {
    conn.execute("PRAGMA foreign_keys = ON;", [])?;

    create_schema(conn)?;

    migrate_project_settings(conn)?;

    // AHORA insertar la fila default si no existe (después de la migración)
    conn.execute(
        "INSERT INTO project_settings (id, theme, focus_mode, auto_save_enabled, auto_save_interval_minutes, language, writing_style, spell_check_languages, updated_at, centered_writing_mode, centered_writing_position)
         SELECT 'default', 'midnight', 'standard', 1, 5, 'es', 'creative', '[\"es\",\"en\"]', CURRENT_TIMESTAMP, 0, 50
         WHERE NOT EXISTS (SELECT 1 FROM project_settings WHERE id = 'default');",
        [],
    )?;

    migrate_manuscript_nodes(conn)?;

    // Las apariciones de las entidades pasan a una sola tabla. Va antes de la
    // siembra para que los tipos de entrada lleguen con la columna que decide
    // si se buscan en el texto de las escenas.
    let migraron_apariciones = migrate_entity_appearances(conn)?;

    seed_entry_types(conn)?;
    seed_categories(conn)?;

    // El tipo de linea narrativa falta en los proyectos anteriores a esta
    // version: la siembra de arriba solo corre con las tablas vacias.
    migrate_plotline_entries(conn)?;

    // ─── Migration: user_version 2 → 3 ────────────────────────────────────────
    // Check current user_version and migrate if needed
    let current_version: i32 = conn
        .query_row("PRAGMA user_version;", [], |row| row.get(0))
        .unwrap_or(2);

    if current_version < 3 {
        // Migrate legacy universe_state to new tables if they have data
        if let Err(e) = migrate_legacy_universe_if_needed(conn) {
            eprintln!("Warning: migration error: {}", e);
        }
    }

    // ─── Migration: user_version 5 → 6 ────────────────────────────────────────
    // Los bloques dejan de repartirse en columnas: cada uno tiene su orden
    // global y su ancho. Va despues de la migracion del universo antiguo,
    // que tambien escribe bloques.
    migrate_block_widths(conn)?;

    // Un proyecto viejo tiene las apariciones calculadas con las reglas
    // antiguas, que no coincidian con las del Lore Master. Se recalculan con
    // las nuevas para que el corkboard y el Lore Master cuenten lo mismo.
    if migraron_apariciones {
        if let Err(e) = crate::mentions::rebuild_appearances_in_conn(conn) {
            eprintln!("Warning: no se pudieron recalcular las apariciones: {}", e);
        }
    }

    conn.execute(&format!("PRAGMA user_version = {};", USER_VERSION), [])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn contar(conn: &Connection, sql: &str) -> i32 {
        conn.query_row(sql, [], |row| row.get(0)).unwrap_or(-1)
    }

    #[test]
    fn el_esquema_crea_todas_las_tablas() {
        let conn = Connection::open_in_memory().unwrap();
        initialize_database(&conn).unwrap();

        let tablas = [
            "project_metadata",
            "project_assets",
            "project_settings",
            "manuscript_nodes",
            "scene_contents",
            "scene_revisions",
            "universe_entities",
            "universe_state",
            "entity_relations",
            "universe_entry_types",
            "universe_categories",
            "universe_entries",
            "universe_blocks",
            "universe_relations",
            "entity_appearances",
            "tags",
            "node_tags",
            "custom_calendars",
            "timeline_events",
            "commits",
            "commit_changes",
            "personal_dictionary",
            "workspace_state",
            "fts_index",
        ];

        for tabla in tablas {
            let existe = contar(
                &conn,
                &format!(
                    "SELECT COUNT(*) FROM sqlite_master WHERE name = '{}';",
                    tabla
                ),
            );
            assert_eq!(existe, 1, "falta la tabla {}", tabla);
        }
    }

    #[test]
    fn el_universo_arranca_con_los_datos_iniciales() {
        let conn = Connection::open_in_memory().unwrap();
        initialize_database(&conn).unwrap();

        assert_eq!(contar(&conn, "SELECT COUNT(*) FROM universe_entry_types;"), 10);
        assert_eq!(contar(&conn, "SELECT COUNT(*) FROM universe_categories;"), 9);
        assert_eq!(contar(&conn, "SELECT COUNT(*) FROM project_settings;"), 1);

        let version: i32 = conn
            .query_row("PRAGMA user_version;", [], |row| row.get(0))
            .unwrap();
        assert_eq!(version, 6);
    }

    #[test]
    fn los_datos_de_los_ajuntos_sobreviven_a_la_migracion() {
        // Tabla antigua, sin `spell_check_languages`: la migracion tiene que
        // recrearla y conservar lo que habia.
        let conn = Connection::open_in_memory().unwrap();
        conn.execute(
            "CREATE TABLE project_settings (
                id TEXT PRIMARY KEY,
                theme TEXT NOT NULL DEFAULT 'midnight',
                focus_mode TEXT NOT NULL DEFAULT 'standard',
                auto_save_enabled INTEGER NOT NULL DEFAULT 1,
                auto_save_interval_minutes INTEGER NOT NULL DEFAULT 5,
                language TEXT NOT NULL DEFAULT 'es',
                writing_style TEXT NOT NULL DEFAULT 'creative',
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO project_settings (id, theme, language) VALUES ('default', 'sepia', 'en');",
            [],
        )
        .unwrap();

        initialize_database(&conn).unwrap();

        let (theme, language, idiomas): (String, String, String) = conn
            .query_row(
                "SELECT theme, language, spell_check_languages FROM project_settings WHERE id = 'default';",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!(theme, "sepia");
        assert_eq!(language, "en");
        assert!(!idiomas.is_empty());
    }

    #[test]
    fn los_nodos_del_manuscrito_ganan_las_columnas_de_metadatos() {
        // Tabla antigua, sin `synopsis`: la migracion la recrea con las
        // columnas nuevas y sin perder los nodos que ya habia.
        let conn = Connection::open_in_memory().unwrap();
        conn.execute(
            "CREATE TABLE manuscript_nodes (
                id TEXT PRIMARY KEY,
                parent_id TEXT,
                title TEXT NOT NULL,
                type TEXT NOT NULL,
                sort_order INTEGER NOT NULL,
                status TEXT DEFAULT 'draft',
                color TEXT,
                tags TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO manuscript_nodes (id, title, type, sort_order) VALUES ('n1', 'Capitulo I', 'chapter', 1);",
            [],
        )
        .unwrap();

        initialize_database(&conn).unwrap();

        let synopsis: Option<String> = conn
            .query_row("SELECT synopsis FROM manuscript_nodes WHERE id = 'n1';", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(synopsis, None, "la columna nueva debe existir y estar vacia");
        assert_eq!(contar(&conn, "SELECT COUNT(*) FROM manuscript_nodes;"), 1);

        let columnas = contar(
            &conn,
            "SELECT COUNT(*) FROM pragma_table_info('manuscript_nodes') WHERE name IN ('synopsis', 'writing_goals', 'author_notes');",
        );
        assert_eq!(columnas, 3);
    }

    #[test]
    fn al_migrar_no_se_pierde_el_texto_de_las_escenas() {
        let conn = Connection::open_in_memory().unwrap();
        create_schema(&conn).unwrap();

        // Se simula una tabla de nodos antigua: sin las columnas de metadatos.
        conn.execute("DROP TABLE manuscript_nodes;", []).unwrap();
        conn.execute(
            "CREATE TABLE manuscript_nodes (
                id TEXT PRIMARY KEY,
                parent_id TEXT,
                title TEXT NOT NULL,
                type TEXT NOT NULL,
                sort_order INTEGER NOT NULL,
                status TEXT DEFAULT 'draft',
                color TEXT,
                tags TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO manuscript_nodes (id, title, type, sort_order) VALUES ('esc-1', 'La llegada', 'scene', 1);",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO scene_contents (node_id, content, plain_text) VALUES ('esc-1', '<p>El viento.</p>', 'El viento.');",
            [],
        )
        .unwrap();

        initialize_database(&conn).unwrap();

        // El texto sigue ahi: la tabla de nodos no se recrea.
        let texto: String = conn
            .query_row(
                "SELECT plain_text FROM scene_contents WHERE node_id = 'esc-1';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(texto, "El viento.");

        // Y las columnas de metadatos estan.
        let columnas = contar(
            &conn,
            "SELECT COUNT(*) FROM pragma_table_info('manuscript_nodes') WHERE name IN ('synopsis', 'writing_goals', 'author_notes');",
        );
        assert_eq!(columnas, 3);
    }


    #[test]
    fn el_universo_antiguo_se_convierte_en_entradas() {
        // Un proyecto de la version 2: el universo entero en un JSON.
        let conn = Connection::open_in_memory().unwrap();
        conn.execute(
            "CREATE TABLE universe_state (id TEXT PRIMARY KEY, data TEXT);",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO universe_state (id, data) VALUES ('default', ?1);",
            [r#"[{"id":"cat-1","name":"Personajes","description":"","entries":[{"id":"e1","name":"Serena","type":"entry","content":"<p>La capitana.</p>"}]}]"#],
        )
        .unwrap();
        conn.execute("PRAGMA user_version = 2;", []).unwrap();

        initialize_database(&conn).unwrap();

        let nombre: String = conn
            .query_row(
                "SELECT name FROM universe_entries WHERE id = 'e1';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(nombre, "Serena");

        let bloques: i32 = conn
            .query_row(
                "SELECT COUNT(*) FROM universe_blocks WHERE entry_id = 'e1';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(bloques, 1);

        let ancho: String = conn
            .query_row(
                "SELECT width FROM universe_blocks WHERE entry_id = 'e1';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(ancho, "full");
    }

}
