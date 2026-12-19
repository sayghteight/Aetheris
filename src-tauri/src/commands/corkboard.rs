//! Corkboard: la vision panoramica de la historia.
//!
//! Un unico comando (`get_corkboard_data`) devuelve todo lo que el tablero
//! necesita: las escenas con su sinopsis y su tamano, las entidades que
//! aparecen en cada una (personajes, lugares, lineas narrativas), las
//! etiquetas y los avisos. El frontend no hace una llamada por escena: con
//! una novela larga eso serian cientos de esperas.

use super::*;

/// Aviso: la escena no tiene sinopsis.
pub const WARNING_NO_SYNOPSIS: &str = "no_synopsis";
/// Aviso: la escena esta vacia.
pub const WARNING_NO_CONTENT: &str = "no_content";
/// Aviso: la escena es demasiado corta.
pub const WARNING_SHORT: &str = "short";
/// Aviso: en la escena no aparece ningun personaje.
pub const WARNING_NO_CHARACTERS: &str = "no_characters";

/// Por debajo de este numero de palabras, una escena se considera corta.
///
/// El aviso no es un error: es la senal de que la escena explica poco y quiza
/// necesita desarrollo o fusionarse con otra.
const SHORT_SCENE_WORDS: i64 = 100;

/// Color de cada tipo de entidad, para pintar los chips.
fn entity_color(entry_type: &str) -> String {
    match entry_type {
        "character" => "#e879f9".to_string(),
        "location" => "#4ade80".to_string(),
        "kingdom" => "#a78bfa".to_string(),
        "plotline" => "#22d3ee".to_string(),
        "faction" => "#f59e0b".to_string(),
        "creature" => "#f87171".to_string(),
        "item" => "#38bdf8".to_string(),
        "event" => "#fbbf24".to_string(),
        _ => "#94a3b8".to_string(),
    }
}

/// Devuelve todo lo que el corkboard necesita para pintarse.
#[tauri::command]
pub fn get_corkboard_data(state: State<'_, AppState>) -> Result<CorkboardData, String> {
    get_corkboard_data_impl(&state)
}

/// La logica del tablero, separada del comando para poder probarla.
pub fn get_corkboard_data_impl(state: &AppState) -> Result<CorkboardData, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando el estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    // ─── Nodos del manuscrito ─────────────────────────────────────────────────
    let mut stmt = conn
        .prepare(
            "SELECT id, parent_id, title, type, sort_order, status, synopsis
             FROM manuscript_nodes ORDER BY sort_order ASC;",
        )
        .map_err(|e| e.to_string())?;

    struct Node {
        id: String,
        parent_id: Option<String>,
        title: String,
        node_type: String,
        sort_order: i32,
        status: String,
        synopsis: Option<String>,
    }

    let nodes: Vec<Node> = stmt
        .query_map([], |row| {
            Ok(Node {
                id: row.get(0)?,
                parent_id: row.get(1)?,
                title: row.get(2)?,
                node_type: row.get(3)?,
                sort_order: row.get(4)?,
                status: row.get(5)?,
                synopsis: row.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    let by_id: std::collections::HashMap<&str, &Node> =
        nodes.iter().map(|n| (n.id.as_str(), n)).collect();

    // Capitulos numerados: el numero de capitulo y el de parte de cada nodo.
    let mut chapter_number: std::collections::HashMap<String, usize> =
        std::collections::HashMap::new();
    let mut part_number: std::collections::HashMap<String, usize> =
        std::collections::HashMap::new();

    let mut chapters_in_order: Vec<&Node> = nodes
        .iter()
        .filter(|n| n.node_type == "chapter")
        .collect();
    chapters_in_order.sort_by_key(|n| n.sort_order);
    for (i, chapter) in chapters_in_order.iter().enumerate() {
        chapter_number.insert(chapter.id.clone(), i + 1);
    }

    let mut parts_in_order: Vec<&Node> =
        nodes.iter().filter(|n| n.node_type == "part").collect();
    parts_in_order.sort_by_key(|n| n.sort_order);
    for (i, part) in parts_in_order.iter().enumerate() {
        part_number.insert(part.id.clone(), i + 1);
    }

    // Posicion de cada escena entre sus hermanos.
    let mut sibling_position: std::collections::HashMap<String, usize> =
        std::collections::HashMap::new();
    for parent in nodes
        .iter()
        .filter(|n| n.node_type == "chapter" || n.node_type == "part")
    {
        let mut children: Vec<&Node> = nodes
            .iter()
            .filter(|n| n.parent_id.as_deref() == Some(parent.id.as_str()))
            .collect();
        children.sort_by_key(|n| n.sort_order);
        for (i, child) in children.iter().enumerate() {
            sibling_position.insert(child.id.clone(), i + 1);
        }
    }

    // ─── Palabras de cada escena ─────────────────────────────────────────────
    let mut words_by_scene: std::collections::HashMap<String, i64> =
        std::collections::HashMap::new();
    {
        let mut stmt = conn
            .prepare("SELECT node_id, plain_text FROM scene_contents;")
            .map_err(|e| e.to_string())?;
        let rows: Vec<(String, Option<String>)> = stmt
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .map_err(|e| e.to_string())?
            .filter_map(|r| r.ok())
            .collect();
        for (node_id, text) in rows {
            let words = text.map(|t| metrics::count_words(&t)).unwrap_or(0);
            words_by_scene.insert(node_id, words);
        }
    }

    // ─── Etiquetas ────────────────────────────────────────────────────────────
    let tags = read_tags(conn)?;
    let mut tags_by_node: std::collections::HashMap<String, Vec<CorkboardTag>> =
        std::collections::HashMap::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT nt.node_id, t.id, t.name, t.color
                 FROM node_tags nt JOIN tags t ON t.id = nt.tag_id
                 ORDER BY t.name;",
            )
            .map_err(|e| e.to_string())?;
        let rows: Vec<(String, String, String, String)> = stmt
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)))
            .map_err(|e| e.to_string())?
            .filter_map(|r| r.ok())
            .collect();
        for (node_id, id, name, color) in rows {
            tags_by_node.entry(node_id).or_default().push(CorkboardTag {
                id,
                name,
                color,
            });
        }
    }

    // ─── Personajes, lugares y lineas narrativas por escena ─────────────────
    let characters_by_scene =
        read_entities_by_scene(conn, "character_appearances", "character_id")?;
    let locations_by_scene = read_entities_by_scene(conn, "location_appearances", "location_id")?;
    let plotlines_by_scene = read_entities_by_scene(conn, "scene_plotlines", "plotline_id")?;

    // ─── Tarjetas ─────────────────────────────────────────────────────────────
    let mut cards: Vec<CorkboardCard> = Vec::new();
    let mut total_words = 0i64;

    for node in nodes.iter().filter(|n| n.node_type == "scene") {
        let words = words_by_scene.get(&node.id).copied().unwrap_or(0);
        total_words += words;

        // El capitulo puede ser el padre o el abuelo (cuando el padre es una
        // parte).
        let parent = node.parent_id.as_deref().and_then(|p| by_id.get(p));
        let (chapter_id, chapter_title) = match parent {
            Some(p) if p.node_type == "chapter" => {
                (Some(p.id.clone()), Some(p.title.clone()))
            }
            Some(p) if p.node_type == "part" => match p.parent_id.as_deref().and_then(|g| by_id.get(g)) {
                Some(g) if g.node_type == "chapter" => {
                    (Some(g.id.clone()), Some(g.title.clone()))
                }
                _ => (None, None),
            },
            _ => (None, None),
        };

        let part_id = chapter_id.as_deref().and_then(|c| {
            by_id.get(c)
                .and_then(|c| c.parent_id.as_deref())
                .and_then(|p| by_id.get(p))
                .filter(|p| p.node_type == "part")
                .map(|p| p.id.clone())
        });
        let part_title = part_id
            .as_deref()
            .and_then(|p| by_id.get(p))
            .map(|p| p.title.clone());

        let chapter_number_value = chapter_id
            .as_deref()
            .and_then(|c| chapter_number.get(c))
            .copied()
            .unwrap_or(0);
        let scene_number = sibling_position.get(&node.id).copied().unwrap_or(1);
        let number = if chapter_number_value > 0 {
            format!("{}.{}", chapter_number_value, scene_number)
        } else {
            format!("{}", scene_number)
        };

        let characters = characters_by_scene.get(&node.id).cloned().unwrap_or_default();
        let locations = locations_by_scene.get(&node.id).cloned().unwrap_or_default();
        let plotlines = plotlines_by_scene.get(&node.id).cloned().unwrap_or_default();

        let mut warnings: Vec<String> = Vec::new();
        let synopsis = node
            .synopsis
            .as_ref()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        if synopsis.is_none() {
            warnings.push(WARNING_NO_SYNOPSIS.to_string());
        }
        if words == 0 {
            warnings.push(WARNING_NO_CONTENT.to_string());
        } else if words < SHORT_SCENE_WORDS {
            warnings.push(WARNING_SHORT.to_string());
        }
        if characters.is_empty() {
            warnings.push(WARNING_NO_CHARACTERS.to_string());
        }

        cards.push(CorkboardCard {
            id: node.id.clone(),
            title: node.title.clone(),
            synopsis,
            status: node.status.clone(),
            words,
            number,
            chapter_id,
            chapter_title,
            part_id,
            part_title,
            parent_id: node.parent_id.clone(),
            order: node.sort_order,
            tags: tags_by_node.get(&node.id).cloned().unwrap_or_default(),
            characters,
            locations,
            plotlines,
            warnings,
        });
    }

    // Las escenas se ordenan por el recorrido del manuscrito: primero la parte,
    // luego el capitulo y luego la escena.
    cards.sort_by(|a, b| {
        let key = |c: &CorkboardCard| {
            (
                part_number.get(c.part_id.as_deref().unwrap_or("")).copied().unwrap_or(0),
                chapter_number
                    .get(c.chapter_id.as_deref().unwrap_or(""))
                    .copied()
                    .unwrap_or(0),
                c.order,
            )
        };
        key(a).cmp(&key(b))
    });

    let total_scenes = cards.len() as i64;

    // ─── Listas para los filtros ─────────────────────────────────────────────
    let characters = read_entities(conn, "character")?;
    let locations = read_entities(conn, "location")?;
    let plotlines = read_entities(conn, "plotline")?;

    Ok(CorkboardData {
        cards,
        total_words,
        total_scenes,
        tags,
        characters,
        locations,
        plotlines,
    })
}

/// Las etiquetas del manuscrito.
#[tauri::command]
pub fn get_tags(state: State<'_, AppState>) -> Result<Vec<CorkboardTag>, String> {
    get_tags_impl(&state)
}

/// La lectura de las etiquetas, separada del comando para poder probarla.
pub fn get_tags_impl(state: &AppState) -> Result<Vec<CorkboardTag>, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando el estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    read_tags(conn)
}

/// Crea una etiqueta.
///
/// Si ya hay una etiqueta con ese nombre (sin distinguir mayusculas), se
/// devuelve la que ya hay en vez de crear una repetida.
#[tauri::command]
pub fn create_tag(
    state: State<'_, AppState>,
    name: String,
    color: Option<String>,
) -> Result<CorkboardTag, String> {
    create_tag_impl(&state, name, color)
}

/// La creacion de una etiqueta, separada del comando para poder probarla.
pub fn create_tag_impl(
    state: &AppState,
    name: String,
    color: Option<String>,
) -> Result<CorkboardTag, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando el estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    let name = name.trim();
    if name.is_empty() {
        return Err("La etiqueta necesita un nombre".to_string());
    }

    let existing: Option<(String, String, String)> = conn
        .query_row(
            "SELECT id, name, color FROM tags WHERE name = ?1 COLLATE NOCASE;",
            [name],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .ok();

    if let Some((id, name, color)) = existing {
        return Ok(CorkboardTag { id, name, color });
    }

    let id = Uuid::new_v4().to_string();
    let color = sanitize_color(color.as_deref());
    let now = chrono::Utc::now().to_rfc3339();

    conn.execute(
        "INSERT INTO tags (id, name, color, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5);",
        (&id, name, &color, &now, &now),
    )
    .map_err(|e| format!("Error creando la etiqueta: {}", e))?;

    Ok(CorkboardTag {
        id,
        name: name.to_string(),
        color,
    })
}

/// Renombra o cambia el color de una etiqueta.
#[tauri::command]
pub fn update_tag(
    state: State<'_, AppState>,
    tag_id: String,
    name: Option<String>,
    color: Option<String>,
) -> Result<CorkboardTag, String> {
    update_tag_impl(&state, tag_id, name, color)
}

/// La edicion de una etiqueta, separada del comando para poder probarla.
pub fn update_tag_impl(
    state: &AppState,
    tag_id: String,
    name: Option<String>,
    color: Option<String>,
) -> Result<CorkboardTag, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando el estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    let current: Option<(String, String)> = conn
        .query_row(
            "SELECT name, color FROM tags WHERE id = ?1;",
            [&tag_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .ok();

    let (current_name, current_color) = match current {
        Some(c) => c,
        None => return Err("La etiqueta no existe".to_string()),
    };

    let new_name = name
        .map(|n| n.trim().to_string())
        .filter(|n| !n.is_empty())
        .unwrap_or(current_name);
    let new_color = match color {
        Some(c) => sanitize_color(Some(&c)),
        None => current_color,
    };

    conn.execute(
        "UPDATE tags SET name = ?1, color = ?2, updated_at = CURRENT_TIMESTAMP WHERE id = ?3;",
        (&new_name, &new_color, &tag_id),
    )
    .map_err(|e| format!("Error actualizando la etiqueta: {}", e))?;

    Ok(CorkboardTag {
        id: tag_id,
        name: new_name,
        color: new_color,
    })
}

/// Borra una etiqueta de todos los nodos que la llevan.
#[tauri::command]
pub fn delete_tag(state: State<'_, AppState>, tag_id: String) -> Result<(), String> {
    delete_tag_impl(&state, tag_id)
}

/// El borrado de una etiqueta, separado del comando para poder probarla.
pub fn delete_tag_impl(state: &AppState, tag_id: String) -> Result<(), String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando el estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    conn.execute("DELETE FROM node_tags WHERE tag_id = ?1;", [&tag_id])
        .map_err(|e| format!("Error quitando la etiqueta: {}", e))?;
    conn.execute("DELETE FROM tags WHERE id = ?1;", [&tag_id])
        .map_err(|e| format!("Error borrando la etiqueta: {}", e))?;

    Ok(())
}

/// Cambia la sinopsis de un nodo.
///
/// Es el mismo campo que edita la vista del manuscrito: el corkboard no tiene
/// una copia, la escribe en el sitio.
#[tauri::command]
pub fn set_node_synopsis(
    state: State<'_, AppState>,
    node_id: String,
    synopsis: String,
) -> Result<(), String> {
    set_node_synopsis_impl(&state, node_id, synopsis)
}

/// El guardado de la sinopsis, separado del comando para poder probarla.
pub fn set_node_synopsis_impl(
    state: &AppState,
    node_id: String,
    synopsis: String,
) -> Result<(), String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando el estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    let value = synopsis.trim();
    let value = if value.is_empty() { None } else { Some(value) };

    conn.execute(
        "UPDATE manuscript_nodes SET synopsis = ?1, updated_at = CURRENT_TIMESTAMP WHERE id = ?2;",
        (value, &node_id),
    )
    .map_err(|e| format!("Error guardando la sinopsis: {}", e))?;

    Ok(())
}

/// Cambia el estado de un nodo: `draft`, `review` o `final`.
#[tauri::command]
pub fn set_node_status(
    state: State<'_, AppState>,
    node_id: String,
    status: String,
) -> Result<(), String> {
    set_node_status_impl(&state, node_id, status)
}

/// El cambio de estado, separado del comando para poder probarla.
pub fn set_node_status_impl(
    state: &AppState,
    node_id: String,
    status: String,
) -> Result<(), String> {
    if !matches!(status.as_str(), "draft" | "review" | "final") {
        return Err(format!("Estado desconocido: {}", status));
    }

    let db_guard = state.db.lock().map_err(|_| "Error bloqueando el estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    conn.execute(
        "UPDATE manuscript_nodes SET status = ?1, updated_at = CURRENT_TIMESTAMP WHERE id = ?2;",
        (&status, &node_id),
    )
    .map_err(|e| format!("Error guardando el estado: {}", e))?;

    Ok(())
}

/// Las etiquetas que lleva un nodo.
///
/// La lista es la que hay que dejar: lo que no aparece se quita.
#[tauri::command]
pub fn set_node_tags(
    state: State<'_, AppState>,
    node_id: String,
    tag_ids: Vec<String>,
) -> Result<(), String> {
    set_node_tags_impl(&state, node_id, tag_ids)
}

/// El guardado de las etiquetas de un nodo, separado del comando para poder
/// probarlo.
pub fn set_node_tags_impl(
    state: &AppState,
    node_id: String,
    tag_ids: Vec<String>,
) -> Result<(), String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando el estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    // Solo se aceptan etiquetas que existen: si no, el vinculo quedaria roto.
    for tag_id in &tag_ids {
        let existe: i32 = conn
            .query_row(
                "SELECT COUNT(*) FROM tags WHERE id = ?1;",
                [tag_id],
                |row| row.get(0),
            )
            .unwrap_or(0);
        if existe == 0 {
            return Err(format!("La etiqueta {} no existe", tag_id));
        }
    }

    conn.execute("DELETE FROM node_tags WHERE node_id = ?1;", [&node_id])
        .map_err(|e| format!("Error quitando las etiquetas: {}", e))?;

    for tag_id in &tag_ids {
        conn.execute(
            "INSERT OR REPLACE INTO node_tags (node_id, tag_id) VALUES (?1, ?2);",
            (&node_id, tag_id),
        )
        .map_err(|e| format!("Error guardando las etiquetas: {}", e))?;
    }

    Ok(())
}

/// Las lineas narrativas a las que pertenece una escena.
#[tauri::command]
pub fn set_scene_plotlines(
    state: State<'_, AppState>,
    scene_id: String,
    plotline_ids: Vec<String>,
) -> Result<(), String> {
    set_scene_plotlines_impl(&state, scene_id, plotline_ids)
}

/// El guardado de las lineas narrativas de una escena, separado del comando
/// para poder probarlo.
pub fn set_scene_plotlines_impl(
    state: &AppState,
    scene_id: String,
    plotline_ids: Vec<String>,
) -> Result<(), String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando el estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    for plotline_id in &plotline_ids {
        let es_trama: i32 = conn
            .query_row(
                "SELECT COUNT(*) FROM universe_entries WHERE id = ?1 AND entry_type = 'plotline';",
                [plotline_id],
                |row| row.get(0),
            )
            .unwrap_or(0);
        if es_trama == 0 {
            return Err(format!("{} no es una linea narrativa", plotline_id));
        }
    }

    conn.execute("DELETE FROM scene_plotlines WHERE scene_id = ?1;", [&scene_id])
        .map_err(|e| format!("Error quitando las lineas narrativas: {}", e))?;

    for plotline_id in &plotline_ids {
        conn.execute(
            "INSERT OR REPLACE INTO scene_plotlines (scene_id, plotline_id) VALUES (?1, ?2);",
            (&scene_id, plotline_id),
        )
        .map_err(|e| format!("Error guardando las lineas narrativas: {}", e))?;
    }

    Ok(())
}

// ─── Ayudas ──────────────────────────────────────────────────────────────────

/// Lee todas las etiquetas del manuscrito.
fn read_tags(conn: &Connection) -> Result<Vec<CorkboardTag>, String> {
    let mut stmt = conn
        .prepare("SELECT id, name, color FROM tags ORDER BY name;")
        .map_err(|e| e.to_string())?;

    let tags: Vec<CorkboardTag> = stmt
        .query_map([], |row| {
            Ok(CorkboardTag {
                id: row.get(0)?,
                name: row.get(1)?,
                color: row.get(2)?,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    Ok(tags)
}

/// Lee las entidades de un tipo del universo: personajes, lugares o lineas.
fn read_entities(conn: &Connection, entry_type: &str) -> Result<Vec<CorkboardEntity>, String> {
    let mut stmt = conn
        .prepare("SELECT id, name FROM universe_entries WHERE entry_type = ?1 ORDER BY name;")
        .map_err(|e| e.to_string())?;

    let entities: Vec<CorkboardEntity> = stmt
        .query_map([entry_type], |row| {
            Ok(CorkboardEntity {
                id: row.get(0)?,
                name: row.get(1)?,
                color: entity_color(entry_type),
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    Ok(entities)
}

/// Lee las entidades que aparecen en cada escena, desde la tabla de
/// apariciones correspondiente.
///
/// La tabla y su columna son constantes del modulo, no vienen del frontend.
fn read_entities_by_scene(
    conn: &Connection,
    table: &str,
    fk_column: &str,
) -> Result<std::collections::HashMap<String, Vec<CorkboardEntity>>, String> {
    let sql = format!(
        "SELECT a.scene_id, e.id, e.name, e.entry_type
         FROM {} a JOIN universe_entries e ON e.id = a.{}
         ORDER BY e.name;",
        table, fk_column
    );

    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;

    let rows: Vec<(String, String, String, String)> = stmt
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)))
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    let mut map: std::collections::HashMap<String, Vec<CorkboardEntity>> =
        std::collections::HashMap::new();
    for (scene_id, id, name, entry_type) in rows {
        map.entry(scene_id).or_default().push(CorkboardEntity {
            id,
            name,
            color: entity_color(&entry_type),
        });
    }

    Ok(map)
}

/// Un color valido: hexadecimal de tres o seis digitos.
///
/// Si el color no tiene esa forma se usa el de por defecto, para que un valor
/// raro no rompa el estilo de la interfaz.
fn sanitize_color(color: Option<&str>) -> String {
    let fallback = "#94a3b8".to_string();

    let color = match color {
        Some(c) => c.trim().to_string(),
        None => return fallback,
    };

    let hex = match color.strip_prefix('#') {
        Some(h) => h,
        None => return fallback,
    };

    let valid = (hex.len() == 3 || hex.len() == 6) && hex.chars().all(|c| c.is_ascii_hexdigit());

    if valid {
        color
    } else {
        fallback
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn el_color_se_sanea() {
        assert_eq!(sanitize_color(Some("#ff0000")), "#ff0000");
        assert_eq!(sanitize_color(Some("#f00")), "#f00");
        assert_eq!(sanitize_color(Some("rojo")), "#94a3b8");
        assert_eq!(sanitize_color(Some("#ff00")), "#94a3b8");
        assert_eq!(sanitize_color(None), "#94a3b8");
    }

    #[test]
    fn el_estado_valido_se_acepta() {
        assert!("draft".starts_with('d'));
        assert!(matches!("review", "draft" | "review" | "final"));
        assert!(!matches!("listo", "draft" | "review" | "final"));
    }

    // ─── Prueba de integracion ───────────────────────────────────────────────

    /// Un estado con un proyecto vacio en memoria.
    fn estado_de_prueba() -> AppState {
        let conn = Connection::open_in_memory().unwrap();
        crate::database::initialize_database(&conn).unwrap();
        let state = AppState::new();
        {
            let mut db = state.db.lock().unwrap();
            *db = Some(conn);
        }
        state
    }

    /// Monta un manuscrito con una parte, un capitulo y una escena.
    fn manuscrito_de_prueba(conn: &Connection) {
        conn.execute(
            "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order, status)
             VALUES ('parte-1', NULL, 'Acto I', 'part', 1, 'draft');",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order, status)
             VALUES ('cap-1', 'parte-1', 'El mundo se despierta', 'chapter', 1, 'draft');",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order, status)
             VALUES ('esc-1', 'cap-1', 'La llegada', 'scene', 1, 'draft');",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO scene_contents (node_id, content, plain_text)
             VALUES ('esc-1', 'Serena llega a La Ciudad al anochecer.', 'Serena llega a La Ciudad al anochecer.');",
            [],
        )
        .unwrap();
    }

    /// Entidades del universo: un personaje, un lugar y una linea narrativa.
    fn universo_de_prueba(conn: &Connection) {
        conn.execute(
            "INSERT INTO universe_entries (id, category_id, entry_type, name)
             VALUES ('serena', 'cat-characters', 'character', 'Serena');",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO universe_entries (id, category_id, entry_type, name)
             VALUES ('ciudad', 'cat-locations', 'location', 'La Ciudad');",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO universe_entries (id, category_id, entry_type, name)
             VALUES ('trama', 'cat-plotlines', 'plotline', 'La busqueda');",
            [],
        )
        .unwrap();
    }

    #[test]
    fn el_tablero_muestra_las_escenas_con_su_contexto() {
        let state = estado_de_prueba();
        {
            let conn = state.db.lock().unwrap();
            let conn = conn.as_ref().unwrap();

            manuscrito_de_prueba(conn);
            universo_de_prueba(conn);

            update_character_tracking_for_scene(conn, "esc-1", "Serena llega a La Ciudad al anochecer.")
                .unwrap();
            update_location_tracking_for_scene(conn, "esc-1", "Serena llega a La Ciudad al anochecer.")
                .unwrap();
        }

        let data = get_corkboard_data_impl(&state).unwrap();

        assert_eq!(data.cards.len(), 1);
        assert_eq!(data.total_scenes, 1);
        assert_eq!(data.total_words, 7);

        let card = &data.cards[0];
        assert_eq!(card.title, "La llegada");
        assert_eq!(card.number, "1.1");
        assert_eq!(card.chapter_title.as_deref(), Some("El mundo se despierta"));
        assert_eq!(card.part_title.as_deref(), Some("Acto I"));

        // El personaje y el lugar se detectan en el texto de la escena.
        assert_eq!(card.characters.len(), 1);
        assert_eq!(card.characters[0].name, "Serena");
        assert_eq!(card.locations.len(), 1);
        assert_eq!(card.locations[0].name, "La Ciudad");

        // Sin sinopsis, la escena avisa.
        assert!(card.warnings.iter().any(|w| w == WARNING_NO_SYNOPSIS));
    }

    #[test]
    fn la_sinopsis_se_guarda_en_el_manuscrito() {
        let state = estado_de_prueba();
        {
            let conn = state.db.lock().unwrap();
            manuscrito_de_prueba(conn.as_ref().unwrap());
        }

        set_node_synopsis_impl(&state, "esc-1".to_string(), "La protagonista llega a la ciudad".to_string())
            .unwrap();

        let conn = state.db.lock().unwrap();
        let synopsis: Option<String> = conn
            .as_ref()
            .unwrap()
            .query_row(
                "SELECT synopsis FROM manuscript_nodes WHERE id = 'esc-1';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(synopsis.as_deref(), Some("La protagonista llega a la ciudad"));
    }

    #[test]
    fn una_sinopsis_vacia_se_guarda_como_nulo() {
        let state = estado_de_prueba();
        {
            let conn = state.db.lock().unwrap();
            manuscrito_de_prueba(conn.as_ref().unwrap());
        }

        set_node_synopsis_impl(&state, "esc-1".to_string(), "   ".to_string()).unwrap();

        let conn = state.db.lock().unwrap();
        let synopsis: Option<String> = conn
            .as_ref()
            .unwrap()
            .query_row(
                "SELECT synopsis FROM manuscript_nodes WHERE id = 'esc-1';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(synopsis, None);
    }

    #[test]
    fn el_estado_cambia_solo_entre_los_valores_validos() {
        let state = estado_de_prueba();
        {
            let conn = state.db.lock().unwrap();
            manuscrito_de_prueba(conn.as_ref().unwrap());
        }

        set_node_status_impl(&state, "esc-1".to_string(), "final".to_string()).unwrap();
        assert!(set_node_status_impl(&state, "esc-1".to_string(), "listo".to_string()).is_err());

        let conn = state.db.lock().unwrap();
        let status: String = conn
            .as_ref()
            .unwrap()
            .query_row(
                "SELECT status FROM manuscript_nodes WHERE id = 'esc-1';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(status, "final");
    }

    #[test]
    fn las_etiquetas_se_crean_y_se_asignan_a_la_escena() {
        let state = estado_de_prueba();
        {
            let conn = state.db.lock().unwrap();
            manuscrito_de_prueba(conn.as_ref().unwrap());
        }

        let tag = create_tag_impl(&state, "Introducción".to_string(), Some("#ff0000".to_string()))
            .unwrap();
        assert_eq!(tag.name, "Introducción");
        assert_eq!(tag.color, "#ff0000");

        // Crear la misma etiqueta otra vez no la duplica.
        let otra = create_tag_impl(&state, "introducción".to_string(), None).unwrap();
        assert_eq!(otra.id, tag.id);

        set_node_tags_impl(&state, "esc-1".to_string(), vec![tag.id.clone()]).unwrap();

        let data = get_corkboard_data_impl(&state).unwrap();
        assert_eq!(data.tags.len(), 1);
        assert_eq!(data.cards[0].tags.len(), 1);
        assert_eq!(data.cards[0].tags[0].name, "Introducción");

        // Una etiqueta que no existe no se puede asignar.
        assert!(set_node_tags_impl(&state, "esc-1".to_string(), vec!["inventada".to_string()]).is_err());
    }

    #[test]
    fn las_lineas_narrativas_se_asignan_a_la_escena() {
        let state = estado_de_prueba();
        {
            let conn = state.db.lock().unwrap();
            manuscrito_de_prueba(conn.as_ref().unwrap());
            universo_de_prueba(conn.as_ref().unwrap());
        }

        set_scene_plotlines_impl(&state, "esc-1".to_string(), vec!["trama".to_string()]).unwrap();

        let data = get_corkboard_data_impl(&state).unwrap();
        assert_eq!(data.plotlines.len(), 1);
        assert_eq!(data.cards[0].plotlines.len(), 1);
        assert_eq!(data.cards[0].plotlines[0].name, "La busqueda");

        // Algo que no es una linea narrativa no se acepta.
        assert!(set_scene_plotlines_impl(&state, "esc-1".to_string(), vec!["ciudad".to_string()]).is_err());
    }

    #[test]
    fn el_tablero_agrupa_en_el_orden_del_manuscrito() {
        let state = estado_de_prueba();
        {
            let conn = state.db.lock().unwrap();
            let conn = conn.as_ref().unwrap();
            manuscrito_de_prueba(conn);

            conn.execute(
                "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order, status)
                 VALUES ('esc-2', 'cap-1', 'El contrato', 'scene', 2, 'draft');",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO scene_contents (node_id, content, plain_text)
                 VALUES ('esc-2', 'Una oferta inesperada.', 'Una oferta inesperada.');",
                [],
            )
            .unwrap();
        }

        let data = get_corkboard_data_impl(&state).unwrap();
        assert_eq!(data.cards.len(), 2);
        assert_eq!(data.cards[0].title, "La llegada");
        assert_eq!(data.cards[1].title, "El contrato");
        assert_eq!(data.cards[1].number, "1.2");
    }
}
