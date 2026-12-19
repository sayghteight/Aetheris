//! Seguimiento de personajes y sus apariciones.

use super::*;

// Helper function to update character tracking for a single scene
pub fn update_character_tracking_for_scene(conn: &Connection, scene_id: &str, content: &str) -> Result<(), String> {
    // Get all characters
    let mut char_stmt = conn
        .prepare("SELECT id, name FROM universe_entries WHERE entry_type = 'character';")
        .map_err(|e| e.to_string())?;

    let characters: Vec<(String, String)> = char_stmt
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    if characters.is_empty() {
        return Ok(());
    }

    let character_names: Vec<String> = characters.iter().map(|(_, name)| name.clone()).collect();

    // Get scene's parent chapter
    let parent_id: Option<String> = conn
        .query_row(
            "SELECT parent_id FROM manuscript_nodes WHERE id = ?1;",
            [scene_id],
            |row| row.get(0),
        )
        .ok();

    // Find the chapter ID
    let chapter_id = if let Some(ref p_id) = parent_id {
        let is_chapter: Option<String> = conn
            .query_row(
                "SELECT id FROM manuscript_nodes WHERE id = ?1 AND type = 'chapter';",
                [p_id],
                |row| row.get(0),
            )
            .ok();

        if let Some(ch_id) = is_chapter {
            ch_id
        } else {
            // Parent might be a part, get the chapter parent
            conn.query_row(
                "SELECT parent_id FROM manuscript_nodes WHERE id = ?1 AND type = 'chapter';",
                [p_id],
                |row| row.get(0),
            )
            .ok()
            .unwrap_or_else(|| p_id.clone())
        }
    } else {
        scene_id.to_string()
    };

    // Delete existing appearances for this scene
    conn.execute(
        "DELETE FROM character_appearances WHERE scene_id = ?1;",
        [scene_id],
    )
    .map_err(|e| format!("Error deleting old appearances: {}", e))?;

    // Extract character mentions from content
    let matched_indices = extract_entity_references_from_content(content, &character_names);

    // Get part_id if exists
    let part_id: Option<String> = conn
        .query_row(
            "SELECT parent_id FROM manuscript_nodes WHERE id = ?1 AND type = 'part';",
            [&chapter_id],
            |row| row.get(0),
        )
        .ok();

    // Insert new appearances
    for matched in matched_indices {
        if matched.starts_with("match_") {
            if let Ok(idx) = matched.replace("match_", "").parse::<usize>() {
                if idx < characters.len() {
                    let (char_id, _char_name) = &characters[idx];
                    let id = Uuid::new_v4().to_string();
                    let now = chrono::Utc::now().to_rfc3339();

                    conn.execute(
                        "INSERT INTO character_appearances (id, character_id, scene_id, chapter_id, part_id, updated_at)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6);",
                        (&id, char_id, scene_id, &chapter_id, &part_id, &now),
                    ).map_err(|e| format!("Error inserting appearance: {}", e))?;
                }
            }
        }
    }

    Ok(())
}

fn extract_entity_references_from_content(content: &str, character_names: &[String]) -> Vec<String> {
    // Extract entity references from scene content using plain-text matching
    // This is a fallback when no explicit reference system exists
    let mut entity_ids = Vec::new();

    // Try to parse as JSON and extract text
    let text = if let Ok(json) = serde_json::from_str::<serde_json::Value>(content) {
        extract_plain_text_from_json(&json)
    } else {
        // Fallback to raw content
        content.to_string()
    };

    // Match character names in the text
    for (i, name) in character_names.iter().enumerate() {
        let name_lower = name.to_lowercase();
        let text_lower = text.to_lowercase();

        // Simple word boundary matching
        if text_lower.contains(&name_lower) {
            // Only add if it's a reasonably standalone mention
            // This avoids matching "Kael" in "Kaelord" etc.
            let start = text_lower.find(&name_lower);
            if let Some(pos) = start {
                let before = if pos > 0 { &text_lower[..pos] } else { "" };
                let after_pos = pos + name_lower.len();
                let after = if after_pos < text_lower.len() { &text_lower[after_pos..] } else { "" };

                // Check for word boundaries (before and after should be non-alphanumeric or empty)
                let valid_before = before.is_empty() || !before.chars().last().map(|c| c.is_alphanumeric()).unwrap_or(false);
                let valid_after = after.is_empty() || !after.chars().next().map(|c| c.is_alphanumeric()).unwrap_or(false);

                if valid_before && valid_after {
                    // Get the actual character ID from the names list
                    // We use index because character_names corresponds to character_ids
                    entity_ids.push(format!("match_{}", i));
                }
            }
        }
    }

    entity_ids
}

pub(crate) fn extract_plain_text_from_json(value: &serde_json::Value) -> String {
    match value {
        serde_json::Value::String(s) => s.clone(),
        serde_json::Value::Array(arr) => {
            let mut result = String::new();
            for v in arr {
                let text = extract_plain_text_from_json(v);
                if !result.is_empty() && !text.is_empty() {
                    result.push(' ');
                }
                result.push_str(&text);
            }
            result
        }
        serde_json::Value::Object(obj) => {
            // Check for text fields in Lexical nodes
            let mut result = String::new();
            for (key, val) in obj {
                if key == "text" || key == "content" || key == "html" {
                    let text = extract_plain_text_from_json(val);
                    if !result.is_empty() && !text.is_empty() {
                        result.push(' ');
                    }
                    result.push_str(&text);
                }
                if key == "children" {
                    let text = extract_plain_text_from_json(val);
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

#[tauri::command]
pub fn get_character_tracking(state: State<'_, AppState>) -> Result<Vec<CharacterTrackingData>, String> {
    let db_guard = state.db.lock().map_err(|_| "Error locking state")?;
    let conn = db_guard.as_ref().ok_or("No project open")?;

    // Get all characters (entries with entry_type = 'character')
    let mut char_stmt = conn
        .prepare("SELECT id, name, metadata FROM universe_entries WHERE entry_type = 'character' ORDER BY name ASC;")
        .map_err(|e| e.to_string())?;

    let characters: Vec<(String, String, String)> = char_stmt
        .query_map([], |row| {
            let id: String = row.get(0)?;
            let name: String = row.get(1)?;
            let metadata_str: Option<String> = row.get(2)?;
            // Extract status from metadata JSON
            let status = if let Some(meta) = metadata_str {
                if let Ok(meta_json) = serde_json::from_str::<serde_json::Value>(&meta) {
                    meta_json.get("status")
                        .and_then(|v| v.as_str())
                        .unwrap_or("alive")
                        .to_string()
                } else {
                    "alive".to_string()
                }
            } else {
                "alive".to_string()
            };
            Ok((id, name, status))
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    // Get all chapters
    let mut chapter_stmt = conn
        .prepare("SELECT id, title, sort_order, parent_id FROM manuscript_nodes WHERE type = 'chapter' ORDER BY sort_order ASC;")
        .map_err(|e| e.to_string())?;

    let chapters: Vec<ChapterInfo> = chapter_stmt
        .query_map([], |row| {
            Ok(ChapterInfo {
                id: row.get(0)?,
                title: row.get(1)?,
                sort_order: row.get(2)?,
                part_id: row.get(3)?,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    let total_chapters = chapters.len() as f64;

    // Get all appearances
    let mut appear_stmt = conn
        .prepare("SELECT character_id, scene_id, chapter_id, updated_at FROM character_appearances;")
        .map_err(|e| e.to_string())?;

    let appearances: Vec<(String, String, String, String)> = appear_stmt
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)))
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    // Build tracking data for each character
    let mut tracking_data = Vec::new();

    for (char_id, char_name, char_status) in characters {
        // Filter appearances for this character
        let char_appearances: Vec<(String, String, String, String)> = appearances
            .iter()
            .filter(|(c_id, _, _, _)| c_id == &char_id)
            .cloned()
            .collect();

        let total = char_appearances.len() as i32;
        let mut chapter_ids: Vec<String> = char_appearances
            .iter()
            .map(|(_, _, ch_id, _)| ch_id.clone())
            .collect();
        chapter_ids.sort();
        chapter_ids.dedup();

        let mut scene_ids: Vec<String> = char_appearances
            .iter()
            .map(|(_, sc_id, _, _)| sc_id.clone())
            .collect();
        scene_ids.sort();

        // Calculate chapter indices
        let mut chapter_indices: Vec<i32> = Vec::new();
        for ch_id in &chapter_ids {
            if let Some(ch) = chapters.iter().find(|c| &c.id == ch_id) {
                chapter_indices.push(ch.sort_order);
            }
        }
        chapter_indices.sort();

        let first_chapter_index = chapter_indices.first().copied().unwrap_or(-1);
        let last_chapter_index = chapter_indices.last().copied().unwrap_or(-1);

        // Get first and last appearance dates
        let mut appear_with_dates: Vec<(String, String, String, String)> = char_appearances
            .iter()
            .filter(|(_, _, _, date)| !date.is_empty())
            .cloned()
            .collect();
        appear_with_dates.sort_by(|a, b| b.3.cmp(&a.3)); // Sort by date desc to get newest first

        let first_appearance = appear_with_dates.last().map(|(_, _, _, d)| d.clone());
        let last_appearance = appear_with_dates.first().map(|(_, _, _, d)| d.clone());

        // Calculate appearance percentage
        let appearance_percentage = if total_chapters > 0.0 {
            (chapter_ids.len() as f64 / total_chapters) * 100.0
        } else {
            0.0
        };

        tracking_data.push(CharacterTrackingData {
            character_id: char_id,
            character_name: char_name,
            character_status: char_status,
            total_appearances: total,
            chapter_ids,
            scene_ids,
            first_chapter_index,
            last_chapter_index,
            first_appearance,
            last_appearance,
            appearance_percentage,
        });
    }

    Ok(tracking_data)
}

#[tauri::command]
pub fn rebuild_character_tracking(state: State<'_, AppState>) -> Result<Vec<CharacterTrackingData>, String> {
    let db_guard = state.db.lock().map_err(|_| "Error locking state")?;
    let conn = db_guard.as_ref().ok_or("No project open")?;

    // Clear existing appearances
    conn.execute("DELETE FROM character_appearances;", [])
        .map_err(|e| format!("Error clearing appearances: {}", e))?;

    // Get all characters with their names
    let mut char_stmt = conn
        .prepare("SELECT id, name, metadata FROM universe_entries WHERE entry_type = 'character';")
        .map_err(|e| e.to_string())?;

    let characters: Vec<(String, String, String)> = char_stmt
        .query_map([], |row| {
            let id: String = row.get(0)?;
            let name: String = row.get(1)?;
            let metadata_str: Option<String> = row.get(2)?;
            let status = if let Some(meta) = metadata_str {
                if let Ok(meta_json) = serde_json::from_str::<serde_json::Value>(&meta) {
                    meta_json.get("status")
                        .and_then(|v| v.as_str())
                        .unwrap_or("alive")
                        .to_string()
                } else {
                    "alive".to_string()
                }
            } else {
                "alive".to_string()
            };
            Ok((id, name, status))
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    let character_names: Vec<String> = characters.iter().map(|(_, name, _)| name.clone()).collect();

    // Get all scenes with their chapter parents
    let mut scene_stmt = conn
        .prepare(
            "SELECT m.id, m.parent_id FROM manuscript_nodes m WHERE m.type = 'scene';"
        )
        .map_err(|e| e.to_string())?;

    let scenes: Vec<(String, Option<String>)> = scene_stmt
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    // For each scene, get its content and find character mentions
    let mut new_appearances = Vec::new();

    for (scene_id, parent_id) in scenes {
        // Get scene content
        let content: Option<String> = conn
            .query_row(
                "SELECT content FROM scene_contents WHERE node_id = ?1;",
                [&scene_id],
                |row| row.get(0),
            )
            .ok();

        if let Some(content) = content {
            // Get matched character indices (format: "match_N")
            let matched_indices = extract_entity_references_from_content(&content, &character_names);

            // Convert indices back to character IDs
            for matched in matched_indices {
                if matched.starts_with("match_") {
                    if let Ok(idx) = matched.replace("match_", "").parse::<usize>() {
                        if idx < characters.len() {
                            let (char_id, _char_name, _char_status) = &characters[idx];

                            // Find the chapter ID
                            let chapter_id = if let Some(p_id) = &parent_id {
                                // Check if parent is a chapter
                                let is_chapter: Option<String> = conn
                                    .query_row(
                                        "SELECT id FROM manuscript_nodes WHERE id = ?1 AND type = 'chapter';",
                                        [p_id],
                                        |row| row.get(0),
                                    )
                                    .ok();

                                if let Some(ch_id) = is_chapter {
                                    ch_id
                                } else {
                                    // Parent might be a part, get the chapter parent
                                    let chapter_id: Option<String> = conn
                                        .query_row(
                                            "SELECT parent_id FROM manuscript_nodes WHERE id = ?1 AND type = 'chapter';",
                                            [p_id],
                                            |row| row.get(0),
                                        )
                                        .ok();
                                    chapter_id.unwrap_or_else(|| p_id.clone())
                                }
                            } else {
                                scene_id.clone() // Use scene_id as fallback
                            };

                            // Get part_id if exists
                            let part_id: Option<String> = conn
                                .query_row(
                                    "SELECT parent_id FROM manuscript_nodes WHERE id = ?1 AND type = 'part';",
                                    [&chapter_id],
                                    |row| row.get(0),
                                )
                                .ok();

                            new_appearances.push((char_id.clone(), scene_id.clone(), chapter_id.clone(), part_id));
                        }
                    }
                }
            }
        }
    }

    // Insert new appearances (deduplicated)
    let mut inserted = std::collections::HashSet::new();
    for (char_id, scene_id, chapter_id, part_id) in new_appearances {
        let key = format!("{}_{}", char_id, scene_id);
        if !inserted.contains(&key) {
            inserted.insert(key);
            let id = Uuid::new_v4().to_string();
            let now = chrono::Utc::now().to_rfc3339();

            conn.execute(
                "INSERT INTO character_appearances (id, character_id, scene_id, chapter_id, part_id, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6);",
                (&id, &char_id, &scene_id, &chapter_id, &part_id, &now),
            ).map_err(|e| format!("Error inserting appearance: {}", e))?;
        }
    }

    // Return updated tracking data
    drop(char_stmt);
    drop(scene_stmt);
    drop(db_guard);

    get_character_tracking(state)
}

#[tauri::command]
pub fn get_chapters_info(state: State<'_, AppState>) -> Result<Vec<ChapterInfo>, String> {
    let db_guard = state.db.lock().map_err(|_| "Error locking state")?;
    let conn = db_guard.as_ref().ok_or("No project open")?;

    let mut stmt = conn
        .prepare("SELECT id, title, sort_order, parent_id FROM manuscript_nodes WHERE type = 'chapter' ORDER BY sort_order ASC;")
        .map_err(|e| e.to_string())?;

    let chapters = stmt
        .query_map([], |row| {
            Ok(ChapterInfo {
                id: row.get(0)?,
                title: row.get(1)?,
                sort_order: row.get(2)?,
                part_id: row.get(3)?,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    Ok(chapters)
}

#[tauri::command]
pub fn get_scenes_for_character(state: State<'_, AppState>, character_id: String) -> Result<Vec<SceneInfo>, String> {
    let db_guard = state.db.lock().map_err(|_| "Error locking state")?;
    let conn = db_guard.as_ref().ok_or("No project open")?;

    let mut stmt = conn
        .prepare(
            "SELECT m.id, m.title, m.sort_order, m.parent_id
             FROM manuscript_nodes m
             INNER JOIN character_appearances ca ON m.id = ca.scene_id
             WHERE ca.character_id = ?1
             ORDER BY m.sort_order ASC;",
        )
        .map_err(|e| e.to_string())?;

    let scenes = stmt
        .query_map([&character_id], |row| {
            Ok(SceneInfo {
                id: row.get(0)?,
                title: row.get(1)?,
                sort_order: row.get(2)?,
                parent_id: row.get(3)?,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    Ok(scenes)
}
