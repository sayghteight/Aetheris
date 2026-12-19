//! Esquema de la base de datos del proyecto.
//!
//! Solo CREATE TABLE y CREATE INDEX: el estado de las tablas, sin datos ni
//! migraciones. Las migraciones viven en `migrations.rs` y los datos
//! iniciales en `seed.rs`.

use rusqlite::{Connection, Result};

/// Crea las tablas y los indices del proyecto.
///
/// Todas las tablas se crean con `IF NOT EXISTS`, asi que esta funcion se
/// puede llamar sobre una base de datos existente sin tocar los datos.
pub fn create_schema(conn: &Connection) -> Result<()> {
    conn.execute(
        "CREATE TABLE IF NOT EXISTS project_metadata (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            author TEXT,
            description TEXT,
            genre TEXT,
            synopsis TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );",
        [],
    )?;

    conn.execute(
        "CREATE TABLE IF NOT EXISTS project_assets (
            id TEXT PRIMARY KEY,
            filename TEXT NOT NULL,
            mime_type TEXT NOT NULL,
            data BLOB NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );",
        [],
    )?;

    conn.execute(
        "CREATE TABLE IF NOT EXISTS manuscript_nodes (
            id TEXT PRIMARY KEY,
            parent_id TEXT,
            title TEXT NOT NULL,
            type TEXT CHECK(type IN ('part', 'chapter', 'scene', 'folder')) NOT NULL,
            sort_order INTEGER NOT NULL,
            status TEXT CHECK(status IN ('draft', 'review', 'final')) DEFAULT 'draft',
            color TEXT,
            tags TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(parent_id) REFERENCES manuscript_nodes(id) ON DELETE CASCADE
        );",
        [],
    )?;

    conn.execute(
        "CREATE TABLE IF NOT EXISTS scene_contents (
            node_id TEXT PRIMARY KEY,
            content TEXT,
            plain_text TEXT,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(node_id) REFERENCES manuscript_nodes(id) ON DELETE CASCADE
        );",
        [],
    )?;

    // ─── Scene Revisions Table ─────────────────────────────────────────────────
    // Cada fila es una copia inmutable del contenido de una escena en el momento
    // en que se guardo la revision. El contenido vivo de la escena sigue
    // en `scene_contents`: las revisiones son historico, no un punto de control.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS scene_revisions (
            id TEXT PRIMARY KEY,
            node_id TEXT NOT NULL,
            revision_number INTEGER NOT NULL,
            label TEXT,
            content TEXT NOT NULL,
            plain_text TEXT,
            word_count INTEGER NOT NULL DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(node_id, revision_number),
            FOREIGN KEY(node_id) REFERENCES manuscript_nodes(id) ON DELETE CASCADE
        );",
        [],
    )?;

    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_scene_revisions_node ON scene_revisions(node_id, revision_number);",
        [],
    )?;

    conn.execute(
        "CREATE TABLE IF NOT EXISTS universe_entities (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            type TEXT CHECK(type IN ('character', 'location', 'item', 'race', 'organization', 'note', 'research')) NOT NULL,
            description TEXT,
            content TEXT,
            attributes TEXT,
            avatar_asset_id TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(avatar_asset_id) REFERENCES project_assets(id) ON DELETE SET NULL
        );",
        [],
    )?;

    conn.execute(
        "CREATE TABLE IF NOT EXISTS universe_state (
            id TEXT PRIMARY KEY,
            data TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );",
        [],
    )?;

    conn.execute(
        "CREATE TABLE IF NOT EXISTS entity_relations (
            source_id TEXT,
            target_id TEXT,
            relation_type TEXT NOT NULL,
            description TEXT,
            PRIMARY KEY (source_id, target_id, relation_type),
            FOREIGN KEY(source_id) REFERENCES universe_entities(id) ON DELETE CASCADE,
            FOREIGN KEY(target_id) REFERENCES universe_entities(id) ON DELETE CASCADE
        );",
        [],
    )?;

    conn.execute(
        "CREATE TABLE IF NOT EXISTS custom_calendars (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            months_json TEXT NOT NULL,
            days_per_week INTEGER DEFAULT 7,
            era_name TEXT
        );",
        [],
    )?;

    conn.execute(
        "CREATE TABLE IF NOT EXISTS timeline_events (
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
            FOREIGN KEY(scene_id) REFERENCES manuscript_nodes(id) ON DELETE SET NULL,
            FOREIGN KEY(calendar_id) REFERENCES custom_calendars(id) ON DELETE SET NULL
        );",
        [],
    )?;

    conn.execute(
        "CREATE TABLE IF NOT EXISTS commits (
            id TEXT PRIMARY KEY,
            parent_id TEXT,
            message TEXT,
            author TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        );",
        [],
    )?;

    conn.execute(
        "CREATE TABLE IF NOT EXISTS commit_changes (
            commit_id TEXT,
            node_id TEXT,
            patch TEXT,
            PRIMARY KEY (commit_id, node_id),
            FOREIGN KEY(commit_id) REFERENCES commits(id) ON DELETE CASCADE
        );",
        [],
    )?;

    conn.execute(
        "CREATE TABLE IF NOT EXISTS project_settings (
            id TEXT PRIMARY KEY,
            theme TEXT NOT NULL DEFAULT 'midnight',
            focus_mode TEXT NOT NULL DEFAULT 'standard',
            auto_save_enabled INTEGER NOT NULL DEFAULT 1,
            auto_save_interval_minutes INTEGER NOT NULL DEFAULT 5,
            language TEXT NOT NULL DEFAULT 'es',
            writing_style TEXT NOT NULL DEFAULT 'creative',
            spell_check_languages TEXT NOT NULL DEFAULT '[\"es\",\"en\"]',
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            centered_writing_mode INTEGER NOT NULL DEFAULT 0,
            centered_writing_position INTEGER NOT NULL DEFAULT 50,
            daily_word_goal INTEGER NOT NULL DEFAULT 1000
        );",
        [],
    )?;

    conn.execute(
        "CREATE VIRTUAL TABLE IF NOT EXISTS fts_index USING fts5(
            id,
            title,
            content,
            type
        );",
        [],
    )?;

    conn.execute(
        "CREATE TABLE IF NOT EXISTS workspace_state (
            id TEXT PRIMARY KEY DEFAULT 'default',
            data TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );",
        [],
    )?;

    // ─── Universe Wiki Tables ─────────────────────────────────────────────────
    // Only create if they don't exist (user_version check handles upgrades)

    // Entry types enum table
    conn.execute(
        "CREATE TABLE IF NOT EXISTS universe_entry_types (
            id TEXT PRIMARY KEY,
            name_es TEXT NOT NULL,
            name_en TEXT NOT NULL,
            icon TEXT NOT NULL,
            color TEXT NOT NULL
        );",
        [],
    )?;

    // Categories
    conn.execute(
        "CREATE TABLE IF NOT EXISTS universe_categories (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            description TEXT,
            icon TEXT,
            color TEXT,
            sort_order INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );",
        [],
    )?;

    // Entries
    conn.execute(
        "CREATE TABLE IF NOT EXISTS universe_entries (
            id TEXT PRIMARY KEY,
            category_id TEXT NOT NULL,
            entry_type TEXT NOT NULL,
            name TEXT NOT NULL,
            brief_description TEXT,
            icon TEXT,
            cover_image_id TEXT,
            layout TEXT DEFAULT '1-col',
            is_featured INTEGER DEFAULT 0,
            tags TEXT,
            metadata TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (category_id) REFERENCES universe_categories(id) ON DELETE CASCADE,
            FOREIGN KEY (entry_type) REFERENCES universe_entry_types(id)
        );",
        [],
    )?;

    // Blocks
    conn.execute(
        "CREATE TABLE IF NOT EXISTS universe_blocks (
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
    )?;

    // Relations
    conn.execute(
        "CREATE TABLE IF NOT EXISTS universe_relations (
            id TEXT PRIMARY KEY,
            source_entry_id TEXT NOT NULL,
            target_entry_id TEXT NOT NULL,
            relation_type TEXT NOT NULL,
            description TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (source_entry_id) REFERENCES universe_entries(id) ON DELETE CASCADE,
            FOREIGN KEY (target_entry_id) REFERENCES universe_entries(id) ON DELETE CASCADE
        );",
        [],
    )?;

    // ─── Character Tracking Table ─────────────────────────────────────────────────
    conn.execute(
        "CREATE TABLE IF NOT EXISTS character_appearances (
            id TEXT PRIMARY KEY,
            character_id TEXT NOT NULL,
            scene_id TEXT NOT NULL,
            chapter_id TEXT NOT NULL,
            part_id TEXT,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(character_id, scene_id),
            FOREIGN KEY (character_id) REFERENCES universe_entries(id) ON DELETE CASCADE,
            FOREIGN KEY (scene_id) REFERENCES manuscript_nodes(id) ON DELETE CASCADE,
            FOREIGN KEY (chapter_id) REFERENCES manuscript_nodes(id) ON DELETE CASCADE
        );",
        [],
    )?;

    // Create index for faster lookups
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_character_appearances_character ON character_appearances(character_id);",
        [],
    )?;

    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_character_appearances_scene ON character_appearances(scene_id);",
        [],
    )?;

    // ─── Métricas de escritura ─────────────────────────────────────────────────
    // Una fila por día local con lo que se ha escrito ese día. Es el histórico
    // que alimenta la sección de métricas de la novela.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS daily_writing_stats (
            day TEXT PRIMARY KEY,
            words_added INTEGER NOT NULL DEFAULT 0,
            total_words INTEGER NOT NULL DEFAULT 0,
            sessions INTEGER NOT NULL DEFAULT 0,
            active_minutes INTEGER NOT NULL DEFAULT 0,
            scenes_touched INTEGER NOT NULL DEFAULT 0,
            is_estimated INTEGER NOT NULL DEFAULT 0,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );",
        [],
    )?;

    // Qué escenas se tocaron cada día, en qué capítulo estaban y cuántas
    // palabras se escribieron en cada una.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS daily_scene_writes (
            day TEXT NOT NULL,
            node_id TEXT NOT NULL,
            chapter_id TEXT,
            words_added INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (day, node_id)
        );",
        [],
    )?;

    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_daily_scene_writes_chapter ON daily_scene_writes(chapter_id);",
        [],
    )?;

    // Totales del proyecto y estado de la sesión de escritura.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS project_stats (
            id TEXT PRIMARY KEY DEFAULT 'default',
            total_words INTEGER NOT NULL DEFAULT 0,
            total_sessions INTEGER NOT NULL DEFAULT 0,
            last_write_at TEXT,
            revisions_backfilled INTEGER NOT NULL DEFAULT 0,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );",
        [],
    )?;

    // ─── Personal Dictionary Table ─────────────────────────────────────────────────
    // Palabras que el usuario ha anadido a su diccionario para que el corrector
    // ortografico no las marque como error.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS personal_dictionary (
            word TEXT PRIMARY KEY,
            language TEXT NOT NULL DEFAULT 'es',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );",
        [],
    )?;

    // ─── Corkboard: etiquetas, localizaciones y lineas narrativas ─────────────────
    // Etiquetas del manuscrito. Una etiqueta tiene color propio y se puede
    // aplicar a cualquier nodo (capitulo o escena). El corkboard usa ese color
    // para pintar la tarjeta.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS tags (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            color TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );",
        [],
    )?;

    conn.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_tags_name ON tags(name COLLATE NOCASE);",
        [],
    )?;

    // Que etiquetas tiene cada nodo del manuscrito.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS node_tags (
            node_id TEXT NOT NULL,
            tag_id TEXT NOT NULL,
            PRIMARY KEY (node_id, tag_id),
            FOREIGN KEY(node_id) REFERENCES manuscript_nodes(id) ON DELETE CASCADE,
            FOREIGN KEY(tag_id) REFERENCES tags(id) ON DELETE CASCADE
        );",
        [],
    )?;

    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_node_tags_tag ON node_tags(tag_id);",
        [],
    )?;

    // Localizaciones que aparecen en cada escena. Es el hermano de
    // `character_appearances`: se calcula al guardar la escena leyendo el texto
    // en busca del nombre del lugar.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS location_appearances (
            id TEXT PRIMARY KEY,
            location_id TEXT NOT NULL,
            scene_id TEXT NOT NULL,
            chapter_id TEXT NOT NULL,
            part_id TEXT,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(location_id, scene_id),
            FOREIGN KEY(location_id) REFERENCES universe_entries(id) ON DELETE CASCADE,
            FOREIGN KEY(scene_id) REFERENCES manuscript_nodes(id) ON DELETE CASCADE,
            FOREIGN KEY(chapter_id) REFERENCES manuscript_nodes(id) ON DELETE CASCADE
        );",
        [],
    )?;

    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_location_appearances_location ON location_appearances(location_id);",
        [],
    )?;

    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_location_appearances_scene ON location_appearances(scene_id);",
        [],
    )?;

    // Linea narrativa a la que pertenece cada escena. A diferencia de los
    // personajes y los lugares, esta relacion no se deduce del texto: la
    // marca el escritor.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS scene_plotlines (
            scene_id TEXT NOT NULL,
            plotline_id TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (scene_id, plotline_id),
            FOREIGN KEY(scene_id) REFERENCES manuscript_nodes(id) ON DELETE CASCADE,
            FOREIGN KEY(plotline_id) REFERENCES universe_entries(id) ON DELETE CASCADE
        );",
        [],
    )?;

    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_scene_plotlines_plotline ON scene_plotlines(plotline_id);",
        [],
    )?;

    Ok(())
}
