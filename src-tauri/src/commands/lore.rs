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
    let db_guard = state.db.lock().map_err(|_| "Error locking state")?;
    let conn = db_guard.as_ref().ok_or("No project open")?;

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
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    lore_appearances_impl(conn)
}

/// El calculo de las apariciones, separado del comando para poder probarlo.
pub fn lore_appearances_impl(conn: &Connection) -> Result<LoreAppearances, String> {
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

    // Las apariciones, sin las que la autora ha excluido.
    let mut app_stmt = conn
        .prepare(
            "SELECT a.scene_id, a.entity_id, e.name, e.entry_type
             FROM entity_appearances a
             JOIN universe_entries e ON e.id = a.entity_id
             WHERE a.kind != 'excluded'
             ORDER BY e.name ASC;",
        )
        .map_err(|e| e.to_string())?;

    let apariciones: Vec<(String, String, String, String)> = app_stmt
        .query_map([], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    let mut by_entity: std::collections::HashMap<String, Vec<EntityAppearance>> =
        std::collections::HashMap::new();
    let mut by_scene: std::collections::HashMap<String, Vec<SceneEntity>> =
        std::collections::HashMap::new();

    for (scene_id, entity_id, name, entry_type) in apariciones {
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
