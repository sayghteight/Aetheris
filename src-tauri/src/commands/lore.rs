//! Menciones en el texto y el lore disponible para una escena.

use super::*;

/// Extract plain text from JSON content (Lexical format)
fn extract_text_from_json_content(content: &str) -> String {
    let text = if let Ok(json) = serde_json::from_str::<serde_json::Value>(content) {
        extract_plain_text_recursive(&json)
    } else {
        content.to_string()
    };
    text.trim().to_string()
}

fn extract_plain_text_recursive(value: &serde_json::Value) -> String {
    match value {
        serde_json::Value::String(s) => s.clone(),
        serde_json::Value::Array(arr) => {
            let mut result = String::new();
            for v in arr {
                let text = extract_plain_text_recursive(v);
                if !result.is_empty() && !text.is_empty() {
                    result.push(' ');
                }
                result.push_str(&text);
            }
            result
        }
        serde_json::Value::Object(obj) => {
            let mut result = String::new();
            for (key, val) in obj {
                if key == "text" || key == "content" || key == "html" {
                    let text = extract_plain_text_recursive(val);
                    if !result.is_empty() && !text.is_empty() {
                        result.push(' ');
                    }
                    result.push_str(&text);
                }
                if key == "children" {
                    let text = extract_plain_text_recursive(val);
                    if !result.is_empty() && !text.is_empty() {
                        result.push(' ');
                    }
                    result.push_str(&text);
                }
            }
            result
        }
        _ => String::new(),
    }
}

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

/// Quita las etiquetas HTML del contenido de una escena y deja el texto plano.
///
/// Las menciones son etiquetas `span` con el nombre dentro, asi que el texto
/// resultante conserva el nombre aunque se quite la marca.
fn strip_html_tags(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut inside_tag = false;

    for ch in html.chars() {
        match ch {
            '<' => inside_tag = true,
            '>' => {
                if inside_tag {
                    inside_tag = false;
                    out.push(' ');
                } else {
                    out.push(ch);
                }
            }
            _ => {
                if !inside_tag {
                    out.push(ch);
                }
            }
        }
    }

    out
}

/// Busca entidades en un texto ya normalizado en minusculas.
///
/// A diferencia de la busqueda por nombre que se hacia antes, no vuelve a
/// bajar el texto en cada entidad: el llamante lo normaliza una sola vez.
/// Ademas prueba todas las apariciones del nombre, no solo la primera: asi
/// "Ruriks" no tapa a un "Rurik" que aparezca mas adelante.
fn find_entities_in_lowered_text(
    text_lower: &str,
    entity_names: &[(String, String)],
) -> Vec<String> {
    let mut found_ids = Vec::new();

    for (id, name) in entity_names {
        let name_lower = name.to_lowercase();

        // Los nombres de dos letras o menos producen falsos positivos con
        // cualquier palabra del texto, asi que no se buscan.
        if name_lower.chars().count() < 3 {
            continue;
        }

        let mut search_from = 0;

        while let Some(pos) = text_lower[search_from..].find(&name_lower) {
            let pos = search_from + pos;
            let before = &text_lower[..pos];
            let after = &text_lower[pos + name_lower.len()..];

            let valid_before = before.chars().last().map(|c| !c.is_alphanumeric()).unwrap_or(true);
            let valid_after = after.chars().next().map(|c| !c.is_alphanumeric()).unwrap_or(true);

            if valid_before && valid_after {
                found_ids.push(id.clone());
                break;
            }

            search_from = pos + 1;

            if search_from >= text_lower.len() {
                break;
            }
        }
    }

    found_ids
}

/// Apariciones de las entidades del universo en el manuscrito.
///
/// Recorre las escenas una sola vez y devuelve dos vistas de lo mismo: las
/// escenas en las que aparece cada entidad (para la ficha del Lore Master) y
/// las entidades que aparecen en cada escena (para las etiquetas del arbol).
#[tauri::command]
pub fn get_lore_appearances(state: State<'_, AppState>) -> Result<LoreAppearances, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    lore_appearances_impl(conn)
}

/// El calculo de las apariciones, separado del comando para poder probarlo.
pub fn lore_appearances_impl(conn: &Connection) -> Result<LoreAppearances, String> {
    // Entidades del universo: id, nombre y tipo.
    let mut entry_stmt = conn
        .prepare("SELECT id, name, entry_type FROM universe_entries ORDER BY name ASC;")
        .map_err(|e| e.to_string())?;

    let entities: Vec<(String, String, String)> = entry_stmt
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    let entity_names: Vec<(String, String)> = entities
        .iter()
        .map(|(id, name, _)| (id.clone(), name.clone()))
        .collect();

    // Escenas con su capitulo, su contenido y su texto plano.
    let mut scene_stmt = conn
        .prepare(
            "SELECT s.id, s.title, COALESCE(p.title, ''), c.content, c.plain_text
             FROM manuscript_nodes s
             LEFT JOIN manuscript_nodes p ON p.id = s.parent_id
             LEFT JOIN scene_contents c ON c.node_id = s.id
             WHERE s.type = 'scene'
             ORDER BY s.sort_order ASC;",
        )
        .map_err(|e| e.to_string())?;

    let scenes: Vec<(String, String, String, Option<String>, Option<String>)> = scene_stmt
        .query_map([], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?))
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    let mut by_entity: std::collections::HashMap<String, Vec<EntityAppearance>> =
        std::collections::HashMap::new();
    let mut by_scene: std::collections::HashMap<String, Vec<SceneEntity>> =
        std::collections::HashMap::new();

    for (scene_id, scene_title, chapter_title, content, plain_text) in scenes {
        // Se buscan las dos fuentes: el texto plano guardado con la escena y el
        // HTML sin etiquetas (donde las menciones aparecen como "@Nombre").
        let stripped = strip_html_tags(&extract_text_from_json_content(&content.unwrap_or_default()));
        let plain = plain_text.unwrap_or_default();
        let text = match (plain.trim().is_empty(), stripped.trim().is_empty()) {
            (true, true) => continue,
            (true, false) => stripped,
            (false, true) => plain,
            (false, false) => format!("{} {}", plain.trim(), stripped),
        };
        let text_lower = text.to_lowercase();

        let mentioned = find_entities_in_lowered_text(&text_lower, &entity_names);
        if mentioned.is_empty() {
            continue;
        }

        let mut scene_entities = Vec::new();

        for entity_id in mentioned {
            if let Some((id, name, entry_type)) = entities.iter().find(|(id, _, _)| *id == entity_id) {
                scene_entities.push(SceneEntity {
                    id: id.clone(),
                    name: name.clone(),
                    entry_type: entry_type.clone(),
                });

                by_entity
                    .entry(entity_id.clone())
                    .or_default()
                    .push(EntityAppearance {
                        chapter_title: chapter_title.clone(),
                        scene_title: scene_title.clone(),
                        scene_id: scene_id.clone(),
                    });
            }
        }

        by_scene.insert(scene_id, scene_entities);
    }

    Ok(LoreAppearances { by_entity, by_scene })
}

// ─── App Settings (local, outside project file) ──────────────────────────────
