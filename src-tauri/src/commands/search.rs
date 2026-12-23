//! Busqueda global sobre el indice FTS.

use super::*;

// Helper: extract plain text snippet from JSON block content
fn extract_snippet_from_content(content_json: &str, query: &str) -> String {
    // Try to parse as JSON and extract text
    if let Ok(value) = serde_json::from_str::<serde_json::Value>(content_json) {
        let texts = extract_text_from_json(&value);
        let all_text = texts.join(" ");
        if !all_text.is_empty() && all_text.to_lowercase().contains(&query.to_lowercase()) {
            let query_lower = query.to_lowercase();
            if let Some(pos) = all_text.to_lowercase().find(&query_lower) {
                // Get char indices instead of byte indices
                let chars: Vec<char> = all_text.chars().collect();
                let start = pos.saturating_sub(40).min(chars.len());
                let end = (pos + query.len() + 60).min(chars.len());
                let snippet: String = chars[start..end].iter().collect();
                let prefix = if start > 0 { "…" } else { "" };
                let suffix = if end < chars.len() { "…" } else { "" };
                return format!("{}{}{}", prefix, snippet, suffix);
            }
        }
        // Truncate to 150 chars safely
        let chars: Vec<char> = all_text.chars().collect();
        if chars.len() > 150 {
            return format!("{}…", chars[..150].iter().collect::<String>());
        }
        if !all_text.is_empty() {
            return all_text;
        }
    }
    // Fallback: treat as plain text, but first clean any HTML
    let cleaned = strip_html_tags(content_json);
    let chars: Vec<char> = cleaned.chars().collect();
    if chars.len() > 150 {
        format!("{}…", chars[..150].iter().collect::<String>())
    } else {
        cleaned
    }
}

// Strip HTML tags from text
fn strip_html_tags(html: &str) -> String {
    let mut result = String::new();
    let mut in_tag = false;
    for c in html.chars() {
        match c {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ => {
                if !in_tag {
                    result.push(c);
                }
            }
        }
    }
    result.trim().to_string()
}

// Helper: recursively extract text from JSON values
fn extract_text_from_json(value: &serde_json::Value) -> Vec<String> {
    let mut texts = Vec::new();
    match value {
        serde_json::Value::String(s) => {
            if !s.trim().is_empty() {
                texts.push(s.trim().to_string());
            }
        }
        serde_json::Value::Array(arr) => {
            for item in arr {
                texts.extend(extract_text_from_json(item));
            }
        }
        serde_json::Value::Object(obj) => {
            // Check common text fields
            let text_keys = ["text", "html", "content", "value", "attribution"];
            for key in text_keys {
                if let Some(v) = obj.get(key) {
                    texts.extend(extract_text_from_json(v));
                }
            }
            // Also check children for nested structures
            if let Some(children) = obj.get("children") {
                texts.extend(extract_text_from_json(children));
            }
        }
        _ => {}
    }
    texts
}

// Escape special FTS5 characters for safe querying
fn escape_fts_query(query: &str) -> String {
    query
        .replace('"', " ")
        .replace('*', " ")
        .replace('(', " ")
        .replace(')', " ")
        .replace(':', " ")
        .replace('^', " ")
        .replace('-', " ")
        .replace('+', " ")
        .replace("  ", " ")
        .trim()
        .to_string()
}

// Get parent chapter title for a scene
fn get_scene_parent_title(conn: &Connection, scene_id: &str) -> Option<String> {
    let parent_id: Option<String> = conn
        .query_row(
            "SELECT parent_id FROM manuscript_nodes WHERE id = ?1;",
            [scene_id],
            |row| row.get(0),
        )
        .ok()?;

    if let Some(pid) = parent_id {
        conn.query_row(
            "SELECT title FROM manuscript_nodes WHERE id = ?1;",
            [pid],
            |row| row.get(0),
        )
        .ok()
    } else {
        None
    }
}

#[tauri::command]
pub fn search_all(state: State<'_, AppState>, query: String) -> Result<Vec<SearchResult>, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // El universo puede estar en el archivo compartido de la saga: entonces
    // todas las novelas de la saga ven los mismos datos.
    let universo = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    if query.trim().is_empty() {
        return Ok(Vec::new());
    }

    let mut all_results: Vec<SearchResult> = Vec::new();

    // ── Search manuscripts (FTS5) ─────────────────────────────────────────────
    // El manuscrito es de la novela, asi que su indice se busca en su archivo.
    // Escape special FTS5 characters and wrap in quotes for phrase search
    let fts_query = format!("\"{}\"", escape_fts_query(&query));

    // Only try FTS search if the query is valid
    if !fts_query.is_empty() && fts_query.len() > 2 {
        if let Ok(mut stmt) = novela.prepare(
            "SELECT id, title, bm25(fts_index) as rank
             FROM fts_index
             WHERE fts_index MATCH ?1 AND type = 'scene'
             ORDER BY rank
             LIMIT 50;",
        ) {
            let rows: Vec<(String, String, f64)> = stmt
                .query_map([&fts_query], |row| {
                    Ok((row.get(0)?, row.get(1)?, row.get(2)?))
                })
                .map_err(|e| e.to_string())
                .ok()
                .map(|m| m.filter_map(|r| r.ok()).collect::<Vec<_>>())
                .unwrap_or_default();

            for (scene_id, title, rank) in rows {
                let snippet = novela
                    .query_row(
                        "SELECT snippet(fts_index, 2, '<mark>', '</mark>', '…', 30) FROM fts_index WHERE id = ?1 AND type = 'scene';",
                        [&scene_id],
                        |row| row.get::<_, String>(0),
                    )
                    .unwrap_or_else(|_| title.clone());

                let chapter_title = get_scene_parent_title(novela, &scene_id);
                let full_snippet = if let Some(ch) = chapter_title {
                    format!("{} › {}", ch, snippet)
                } else {
                    snippet
                };

                all_results.push(SearchResult {
                    id: scene_id,
                    title,
                    snippet: full_snippet,
                    rank,
                    result_type: "scene".to_string(),
                    category: None,
                    category_id: None,
                });
            }
        }
    }

    // ── Search universe (new tables + legacy JSON) ───────────────────────────
    // El universo es de la saga: todas sus novelas ven las mismas entradas.

    // Search in new universe tables first
    // El patron escapa los comodines de `LIKE`, asi que el `%` o el `_` del
    // usuario se buscan como texto y no como comodines.
    let search_pattern = like_pattern(&query);

    if let Ok(mut universe_stmt) = universo.prepare(
        "SELECT e.id, e.name, e.entry_type, e.brief_description, c.name as category_name, c.id as category_id
         FROM universe_entries e
         LEFT JOIN universe_categories c ON e.category_id = c.id
         WHERE LOWER(e.name) LIKE ?1 ESCAPE '\\' OR LOWER(e.brief_description) LIKE ?1 ESCAPE '\\'
         ORDER BY e.name ASC
         LIMIT 30;",
    ) {
        let universe_rows: Vec<(String, String, String, Option<String>, Option<String>, Option<String>)> = universe_stmt
            .query_map([&search_pattern], |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                    row.get(5)?,
                ))
            })
            .ok()
            .map(|m| m.filter_map(|r| r.ok()).collect())
            .unwrap_or_default();

        for (id, name, _entry_type, brief_desc, cat_name, cat_id) in universe_rows {
            let snippet = brief_desc.unwrap_or_default();
            let chars: Vec<char> = snippet.chars().collect();
            let final_snippet = if chars.len() > 150 {
                format!("{}…", chars[..150].iter().collect::<String>())
            } else {
                snippet
            };

            all_results.push(SearchResult {
                id,
                title: name,
                snippet: final_snippet,
                rank: 0.0,
                result_type: "universe".to_string(),
                category: cat_name,
                category_id: cat_id,
            });
        }
    }

    // Also search in universe blocks content for richer results
    if let Ok(mut blocks_stmt) = universo.prepare(
        "SELECT e.id, e.name, c.name as category_name, c.id as category_id, b.content
         FROM universe_entries e
         LEFT JOIN universe_categories c ON e.category_id = c.id
         LEFT JOIN universe_blocks b ON e.id = b.entry_id
         WHERE b.content LIKE ?1 ESCAPE '\\' AND LOWER(e.name) NOT LIKE ?1 ESCAPE '\\'
         ORDER BY e.name ASC
         LIMIT 20;",
    ) {
        let block_rows: Vec<(String, String, Option<String>, Option<String>, String)> = blocks_stmt
            .query_map([&search_pattern], |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                ))
            })
            .ok()
            .map(|m| m.filter_map(|r| r.ok()).collect())
            .unwrap_or_default();

        for (id, name, cat_name, cat_id, content) in block_rows {
            // Try to extract a snippet from the JSON content
            let snippet = extract_snippet_from_content(&content, &query);
            all_results.push(SearchResult {
                id,
                title: name,
                snippet,
                rank: 1.0,
                result_type: "universe".to_string(),
                category: cat_name,
                category_id: cat_id,
            });
        }
    }

    // Search legacy universe_state JSON (for data not yet migrated)
    let universe_payload: Option<String> = universo
        .query_row(
            "SELECT data FROM universe_state WHERE id = 'default' LIMIT 1;",
            [],
            |row| row.get(0),
        )
        .ok();

    if let Some(payload) = universe_payload {
        // Use serde_json::Value for flexible parsing of potentially malformed legacy data
        if let Ok(json_value) = serde_json::from_str::<serde_json::Value>(&payload) {
            let query_lower = query.to_lowercase();

            // Handle both array format and object format
            let categories_array = if json_value.is_array() {
                json_value.as_array().cloned().unwrap_or_default()
            } else if let Some(arr) = json_value.get("categories").and_then(|v| v.as_array()) {
                arr.clone()
            } else if let Some(arr) = json_value.get("entries").and_then(|v| v.as_array()) {
                arr.clone()
            } else {
                Vec::new()
            };

            for category_val in categories_array {
                let cat_name = category_val.get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Sin categoría")
                    .to_string();
                let cat_id = category_val.get("id")
                    .and_then(|v| v.as_str())
                    .map(String::from);

                let entries_array = category_val.get("entries")
                    .and_then(|v| v.as_array())
                    .cloned()
                    .unwrap_or_default();

                for entry_val in entries_array {
                    let entry_name = entry_val.get("name")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();

                    if entry_name.to_lowercase().contains(&query_lower) {
                        let content_val = entry_val.get("content");
                        let snippet = content_val
                            .and_then(|v| v.as_str())
                            .map(|s| {
                                let chars: Vec<char> = s.chars().collect();
                                if chars.len() > 150 {
                                    format!("{}…", chars[..150].iter().collect::<String>())
                                } else {
                                    s.to_string()
                                }
                            })
                            .unwrap_or_default();

                        let entry_id = entry_val.get("id")
                            .and_then(|v| v.as_str())
                            .unwrap_or("unknown")
                            .to_string();

                        all_results.push(SearchResult {
                            id: entry_id,
                            title: entry_name,
                            snippet,
                            rank: 0.5,
                            result_type: "universe".to_string(),
                            category: Some(cat_name.clone()),
                            category_id: cat_id.clone(),
                        });
                    }
                }
            }
        }
    }

    // Sort all results by rank
    all_results.sort_by(|a, b| a.rank.partial_cmp(&b.rank).unwrap_or(std::cmp::Ordering::Equal));

    Ok(all_results)
}

// ─── Export Commands ──────────────────────────────────────────────────────────
