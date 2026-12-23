//! Menciones en el texto y el lore disponible para una escena.

use super::*;

/// Convert plain text entity names in HTML content to mention nodes
/// Only replaces text that is NOT inside existing HTML tags or attributes
fn convert_text_to_mentions(html: &str, entities: &[(String, String, String, Option<String>)]) -> String {
    // Sort entities by name length (longest first) to avoid partial replacements
    let mut sorted_entities = entities.to_vec();
    sorted_entities.sort_by(|a, b| b.1.len().cmp(&a.1.len()));

    let mut result = html.to_string();

    for entity in &sorted_entities {
        let (id, name, entry_type, _) = entity;
        // Build the mention HTML span
        let mention_html = format!(
            r#"<span data-character-mention data-id="{}" data-name="{}" data-type="{}">@{}</span>"#,
            id, name, entry_type, name
        );

        // Split HTML by tags to process only text nodes
        let parts: Vec<&str> = result.split(|c| c == '<').collect();
        let mut new_parts: Vec<String> = Vec::with_capacity(parts.len());

        for (i, part) in parts.iter().enumerate() {
            if i == 0 {
                // First part is before any tag, process it
                let processed = replace_text_with_mention(part, name, mention_html.as_str());
                new_parts.push(processed);
            } else if part.starts_with('/') || part.starts_with("span") || part.starts_with("data-character-mention") {
                // This is a closing tag or our mention tag, keep as-is
                new_parts.push(format!("<{}", part));
            } else if part.find('>').is_some() {
                // This is an opening tag, keep as-is
                new_parts.push(format!("<{}", part));
            } else {
                // This might be a text node fragment
                let processed = replace_text_with_mention(part, name, mention_html.as_str());
                new_parts.push(processed);
            }
        }

        result = new_parts.join("");
    }

    result
}

/// Replace plain text name with mention HTML, respecting word boundaries
fn replace_text_with_mention(text: &str, name: &str, mention_html: &str) -> String {
    let regex_pattern = format!(
        r"(?i)(?<![\w@])({})(?![@>\w])",
        regex::escape(name)
    );

    let re = match regex::Regex::new(&regex_pattern) {
        Ok(r) => r,
        Err(_) => return text.to_string(),
    };

    re.replace_all(text, mention_html).to_string()
}

#[tauri::command]
pub fn auto_convert_mentions(state: State<'_, AppState>, content: String) -> Result<String, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // Las entidades viven en el universo, que puede estar en el archivo
    // compartido de la saga.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    // Get all universe entries
    let mut entry_stmt = conn
        .prepare(
            "SELECT e.id, e.name, e.entry_type, e.brief_description, COALESCE(c.name, 'Other') as category_name
             FROM universe_entries e
             LEFT JOIN universe_categories c ON e.category_id = c.id
             ORDER BY LENGTH(e.name) DESC;",
        )
        .map_err(|e| e.to_string())?;

    let entries: Vec<(String, String, String, Option<String>)> = entry_stmt
        .query_map([], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    let result = convert_text_to_mentions(&content, &entries);

    Ok(result)
}

/// Apariciones de las entidades del universo en el manuscrito.
///
/// Lee la tabla de apariciones, que se recalcula al guardar cada escena: lo
/// que cuenta el Lore Master es exactamente lo que cuenta el corkboard.
///
/// Devuelve dos vistas de lo mismo: las escenas en las que aparece cada
/// entidad (para la ficha del Lore Master) y las entidades que aparecen en
/// cada escena (para las etiquetas del arbol).
#[tauri::command]
pub fn get_lore_appearances(state: State<'_, AppState>) -> Result<LoreAppearances, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // Las escenas y las apariciones estan en la novela; los nombres de las
    // entidades, en el universo, que puede estar en el archivo de la saga.
    let universo = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => conn,
    };

    lore_appearances_impl(conn, universo)
}

/// El calculo de las apariciones, separado del comando para poder probarlo.
pub fn lore_appearances_impl(conn: &Connection, universo: &Connection) -> Result<LoreAppearances, String> {
    // Escenas con su titulo y su capitulo. El capitulo puede ser el padre o
    // el abuelo, cuando el padre es una parte.
    let mut scene_stmt = conn
        .prepare(
            "SELECT s.id, s.title,
                    COALESCE(
                      (SELECT c.title FROM manuscript_nodes c
                        WHERE c.id = s.parent_id AND c.type = 'chapter'),
                      (SELECT c.title FROM manuscript_nodes c
                        WHERE c.id = (SELECT p.parent_id FROM manuscript_nodes p WHERE p.id = s.parent_id)
                          AND c.type = 'chapter'),
                      '')
             FROM manuscript_nodes s
             WHERE s.type = 'scene'
             ORDER BY s.sort_order ASC;",
        )
        .map_err(|e| e.to_string())?;

    let escenas: Vec<(String, String, String)> = scene_stmt
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    let titulos: std::collections::HashMap<String, (String, String)> = escenas
        .into_iter()
        .map(|(id, titulo, capitulo)| (id, (capitulo, titulo)))
        .collect();

    // Las apariciones de la novela, sin las que la autora ha excluido.
    let mut app_stmt = conn
        .prepare(
            "SELECT a.scene_id, a.entity_id
             FROM entity_appearances a
             WHERE a.kind != 'excluded'
             ORDER BY a.entity_id ASC;",
        )
        .map_err(|e| e.to_string())?;

    // Los nombres de las entidades, que estan en el universo.
    let mut ent_stmt = universo
        .prepare("SELECT id, name, entry_type FROM universe_entries;")
        .map_err(|e| e.to_string())?;

    let entidades: std::collections::HashMap<String, (String, String)> = {
        let filas = ent_stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    (row.get::<_, String>(1)?, row.get::<_, String>(2)?),
                ))
            })
            .map_err(|e| e.to_string())?;
        filas.filter_map(|r| r.ok()).collect()
    };

    let apariciones: Vec<(String, String)> = {
        let filas = app_stmt
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .map_err(|e| e.to_string())?;
        filas.filter_map(|r| r.ok()).collect()
    };

    let mut by_entity: std::collections::HashMap<String, Vec<EntityAppearance>> =
        std::collections::HashMap::new();
    let mut by_scene: std::collections::HashMap<String, Vec<SceneEntity>> =
        std::collections::HashMap::new();

    for (scene_id, entity_id) in apariciones {
        // Una entidad que ya no existe —se borro de la saga— no cuenta.
        let Some((name, entry_type)) = entidades.get(&entity_id) else {
            continue;
        };

        let (chapter_title, scene_title) = match titulos.get(&scene_id) {
            Some((capitulo, titulo)) => (capitulo.clone(), titulo.clone()),
            None => (String::new(), String::new()),
        };

        by_scene
            .entry(scene_id.clone())
            .or_default()
            .push(SceneEntity {
                id: entity_id.clone(),
                name: name.clone(),
                entry_type: entry_type.clone(),
            });

        by_entity
            .entry(entity_id)
            .or_default()
            .push(EntityAppearance {
                chapter_title,
                scene_title,
                scene_id,
            });
    }

    Ok(LoreAppearances { by_entity, by_scene })
}

// ─── App Settings (local, outside project file) ──────────────────────────────
