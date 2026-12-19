//! Datos iniciales de la base de datos.
//!
//! Los tipos de entrada del universo y las categorias por defecto se insertan
//! solo si la tabla correspondiente esta vacia, de modo que un proyecto que
//! ya los tenga personalizados no los ve alterados.

use rusqlite::{Connection, Result};

/// Inserta los tipos de entrada del universo (personaje, lugar, objeto...).
pub fn seed_entry_types(conn: &Connection) -> Result<()> {
    // Seed default entry types if table is empty
    let type_count: i32 = conn
        .query_row("SELECT COUNT(*) FROM universe_entry_types;", [], |row| row.get(0))
        .unwrap_or(0);

    if type_count == 0 {
        conn.execute(
            "INSERT INTO universe_entry_types (id, name_es, name_en, icon, color, detect_mentions) VALUES
            ('character', 'Personaje', 'Character', 'user', '#e879f9', 1),
            ('location', 'Lugar', 'Location', 'map-pin', '#4ade80', 1),
            ('faction', 'Faccion', 'Faction', 'users', '#f59e0b', 1),
            ('kingdom', 'Reino', 'Kingdom', 'crown', '#a78bfa', 1),
            ('creature', 'Criatura', 'Creature', 'paw-print', '#f87171', 1),
            ('item', 'Objeto', 'Item', 'gem', '#38bdf8', 1),
            ('event', 'Evento', 'Event', 'calendar', '#fbbf24', 1),
            ('concept', 'Concepto', 'Concept', 'lightbulb', '#94a3b8', 1),
            ('plotline', 'Linea narrativa', 'Plotline', 'git-branch', '#22d3ee', 0),
            ('other', 'Otro', 'Other', 'file-text', '#6ee7b7', 1);",
            [],
        )?;
    }

    Ok(())
}

/// Inserta las categorias por defecto del universo.
pub fn seed_categories(conn: &Connection) -> Result<()> {
    // Seed default categories if table is empty (always check, not tied to user_version)
    let cat_count: i32 = conn
        .query_row("SELECT COUNT(*) FROM universe_categories;", [], |row| row.get(0))
        .unwrap_or(0);

    if cat_count == 0 {
        let now = chrono::Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO universe_categories (id, name, description, icon, color, sort_order, created_at, updated_at) VALUES
            ('cat-characters', 'Personajes', 'Definicion de perfiles, relaciones y motivaciones', 'user', '#e879f9', 0, ?1, ?2),
            ('cat-locations', 'Lugares', 'Organizacion de ubicaciones, ambientes y secretos', 'map-pin', '#4ade80', 1, ?1, ?2),
            ('cat-items', 'Objetos', 'Artefactos, reliquias y simbolos', 'gem', '#38bdf8', 2, ?1, ?2),
            ('cat-factions', 'Facciones', 'Grupos, organizaciones y alianzas', 'users', '#f59e0b', 3, ?1, ?2),
            ('cat-kingdoms', 'Reinos', 'Reinos, imperios y entidades politicas', 'crown', '#a78bfa', 4, ?1, ?2),
            ('cat-creatures', 'Criaturas', 'Bestias, monstruos y seres fantasticos', 'paw-print', '#f87171', 5, ?1, ?2),
            ('cat-events', 'Eventos', 'Sucesos historicos y momentos clave', 'calendar', '#fbbf24', 6, ?1, ?2),
            ('cat-concepts', 'Conceptos', 'Ideas, temas y elementos abstractos', 'lightbulb', '#94a3b8', 7, ?1, ?2),
            ('cat-plotlines', 'Lineas narrativas', 'Tramas que atraviesan la historia', 'git-branch', '#22d3ee', 8, ?1, ?2);",
            [&now, &now],
        )?;
    }

    Ok(())
}
