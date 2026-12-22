//! Contenido de las escenas: lectura, guardado, fusion y division.

use super::*;
use crate::mentions::update_appearances_for_scene;

// ─── Corte de texto y de HTML ───────────────────────────────────────────────
//
// Los indices que llegan del frontend son de CARACTERES, no de bytes: el
// frontend cuenta con `Array.from(texto).length`, que cuenta puntos de
// codigo. Rust, en cambio, indexa por bytes y `String::split_at` entra en
// panic si el indice cae dentro de un caracter multibyte (una `ñ` ocupa dos
// bytes UTF-8). Sin esta conversion, dividir una escena en el primer
// caracter acentuado tumba la aplicacion.

/// Convierte un indice de caracteres a un indice de bytes.
///
/// Devuelve `None` si el indice excede el numero de caracteres del texto.
fn byte_index_de_char(texto: &str, indice: usize) -> Option<usize> {
    if indice == 0 {
        return Some(0);
    }
    texto.char_indices().nth(indice).map(|(i, _)| i)
}

/// Corta un texto en un indice de caracteres, sin entrar en panic.
///
/// Un indice fuera de rango deja el texto entero en la primera parte.
fn cortar_en_char(texto: &str, indice: usize) -> (&str, &str) {
    match byte_index_de_char(texto, indice) {
        Some(byte) => texto.split_at(byte),
        None => (texto, ""),
    }
}

/// Elementos HTML que no tienen etiqueta de cierre.
const ETIQUETAS_VACIAS: [&str; 14] = [
    "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source",
    "track", "wbr",
];

/// Devuelve las etiquetas abiertas justo antes del offset dado.
///
/// Cada elemento guarda el nombre de la etiqueta y el texto original de su
/// etiqueta de apertura, para poder reabrirla con sus atributos.
fn etiquetas_abiertas_en(html: &str, offset: usize) -> Vec<(String, String)> {
    let mut abiertas: Vec<(String, String)> = Vec::new();
    let limite = offset.min(html.len());
    let mut i = 0usize;

    while i < limite {
        if html.as_bytes()[i] != b'<' {
            i += 1;
            continue;
        }

        // Comentario: se salta entero.
        if html[i..].starts_with("<!--") {
            match html[i..].find("-->") {
                Some(p) => {
                    i += p + 3;
                    continue;
                }
                None => break,
            }
        }

        let Some(cierre) = html[i..].find('>') else {
            break;
        };
        let cuerpo = &html[i + 1..i + cierre];
        i += cierre + 1;

        if let Some(nombre) = cuerpo.strip_prefix('/') {
            let nombre = nombre
                .trim()
                .split_whitespace()
                .next()
                .unwrap_or("")
                .to_lowercase();
            if let Some(pos) = abiertas.iter().rposition(|(n, _)| *n == nombre) {
                abiertas.truncate(pos);
            }
            continue;
        }

        let nombre = cuerpo
            .trim()
            .split(|c: char| c.is_whitespace() || c == '/' || c == '>')
            .next()
            .unwrap_or("")
            .to_lowercase();
        if nombre.is_empty()
            || cuerpo.trim_end().ends_with('/')
            || ETIQUETAS_VACIAS.contains(&nombre.as_str())
        {
            continue;
        }
        abiertas.push((nombre, format!("<{}>", cuerpo)));
    }

    abiertas
}

/// Traduce un indice del texto plano a su equivalente en el HTML.
///
/// El texto plano de una escena se construye en el frontend reemplazando cada
/// etiqueta del HTML por un espacio, asi que el recorrido es exacto: cada
/// etiqueta cuenta como un caracter del texto plano y cada caracter visible
/// como uno.
fn offset_html_de_texto_plano(html: &str, indice: usize) -> usize {
    let mut restante = indice;
    // El texto plano se guarda recortado, asi que el comienzo del HTML
    // (sus etiquetas iniciales) no cuenta.
    let mut recortando = true;
    let mut i = 0usize;

    while i < html.len() {
        if html.as_bytes()[i] == b'<' {
            let Some(cierre) = html[i..].find('>') else {
                break;
            };
            let fin = i + cierre + 1;
            // Cada etiqueta aporta un espacio al texto plano.
            if !recortando {
                if restante == 0 {
                    return i;
                }
                restante -= 1;
            }
            i = fin;
            continue;
        }

        let Some(ch) = html[i..].chars().next() else {
            break;
        };
        let ancho = ch.len_utf8();
        if recortando {
            if ch.is_whitespace() {
                i += ancho;
                continue;
            }
            recortando = false;
        }
        if restante == 0 {
            return i;
        }
        restante -= 1;
        i += ancho;
    }

    html.len()
}

/// Corta el HTML de una escena dejando las dos partes con etiquetas
/// equilibradas.
///
/// El corte cae dentro de un bloque (`<p>Hola <em>mundo</em></p>`). En la
/// primera parte se cierra lo que queda abierto y en la segunda se abre lo que
/// estaba abierto, de modo que ninguna de las dos sale con las etiquetas rotas
/// a medias.
fn cortar_html(html: &str, offset: usize) -> (String, String) {
    let offset = offset.min(html.len());
    let abiertas = etiquetas_abiertas_en(html, offset);

    let cierre: String = abiertas
        .iter()
        .rev()
        .map(|(nombre, _)| format!("</{}>", nombre))
        .collect();
    let apertura: String = abiertas.iter().map(|(_, texto)| texto.clone()).collect();

    (
        format!("{}{}", &html[..offset], cierre),
        format!("{}{}", apertura, &html[offset..]),
    )
}

fn normalize_scene_text(raw_content: &str, plain_text: &str) -> String {
    let plain_text = plain_text.trim();
    if !plain_text.is_empty() {
        return plain_text.to_string();
    }

    let trimmed = raw_content.trim();
    if trimmed.is_empty() || trimmed == "{}" {
        return String::new();
    }

    if let Ok(value) = serde_json::from_str::<serde_json::Value>(trimmed) {
        let mut texts = Vec::new();
        collect_text_values(&value, &mut texts);
        let normalized = texts.join("\n").trim().to_string();
        if !normalized.is_empty() {
            return normalized;
        }
    }

    trimmed.to_string()
}

fn collect_text_values(value: &serde_json::Value, texts: &mut Vec<String>) {
    match value {
        serde_json::Value::Array(items) => {
            for item in items {
                collect_text_values(item, texts);
            }
        }
        serde_json::Value::Object(map) => {
            if let Some(text) = map.get("text").and_then(|value| value.as_str()) {
                if !text.trim().is_empty() {
                    texts.push(text.trim().to_string());
                }
            }

            if let Some(children) = map.get("children") {
                collect_text_values(children, texts);
            } else {
                for (_, child) in map.iter() {
                    if child.is_array() || child.is_object() {
                        collect_text_values(child, texts);
                    }
                }
            }
        }
        _ => {}
    }
}

#[tauri::command]
pub fn get_scene_content(state: State<'_, AppState>, node_id: String) -> Result<Option<String>, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_ok_or("No hay proyecto abierto")?;

    let mut stmt = conn
        .prepare("SELECT content FROM scene_contents WHERE node_id = ?1 LIMIT 1;")
        .map_err(|e| e.to_string())?;

    let content: Option<String> = stmt
        .query_row([&node_id], |row| row.get(0))
        .ok();

    Ok(content)
}

#[tauri::command]
pub fn get_scene_plain_text(state: State<'_, AppState>, node_id: String) -> Result<Option<String>, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_ok_or("No hay proyecto abierto")?;

    let mut stmt = conn
        .prepare("SELECT plain_text FROM scene_contents WHERE node_id = ?1 LIMIT 1;")
        .map_err(|e| e.to_string())?;

    let texto: Option<String> = stmt.query_row([&node_id], |row| row.get(0)).ok();

    Ok(texto)
}

#[tauri::command]
pub fn update_scene_content(
    state: State<'_, AppState>,
    node_id: String,
    content: String,
    plain_text: String,
) -> Result<(), String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let conn = db_guard.as_ref().ok_ok_or("No hay proyecto abierto")?;
    let universo = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => conn,
    };

    save_scene_content(conn, universo, &node_id, &content, &plain_text)
}

/// Guarda el contenido vivo de una escena y actualiza lo que depende de el
/// (indice de busqueda y seguimiento de personajes).
///
/// Lo comparten el guardado normal y la restauracion de una revision, para
/// que ambos caminos deje el proyecto en el mismo estado.
///
/// El universo puede estar en otro archivo —el compartido de la saga—, asi
/// que se reciben las dos conexiones: la de la novela, donde se guarda el
/// texto, y la del universo, donde se buscan los nombres de las entidades.
pub fn save_scene_content(
    conn: &Connection,
    universo: &Connection,
    node_id: &str,
    content: &str,
    plain_text: &str,
) -> Result<(), String> {
    let normalized_text = normalize_scene_text(content, plain_text);

    // Las estadisticas del proyecto tienen que existir ANTES de guardar el
    // texto: su total de palabras es la linea base sobre la que se calcula la
    // diferencia de este guardado.
    let _ = ensure_project_stats(conn);

    // Palabras que tenía la escena antes de este guardado: la diferencia es
    // lo que se ha escrito (o borrado) en esta sesión, y es lo que alimenta las
    // métricas del día.
    let previous_words: i64 = conn
        .query_row(
            "SELECT COALESCE(plain_text, '') FROM scene_contents WHERE node_id = ?1 LIMIT 1;",
            [node_id],
            |row| row.get::<_, String>(0),
        )
        .map(|text| count_words(&text))
        .unwrap_or(0);

    // Store raw editor content in `content` and normalized plain text in `plain_text`.
    conn.execute(
        "INSERT INTO scene_contents (node_id, content, plain_text, updated_at)
         VALUES (?1, ?2, ?3, CURRENT_TIMESTAMP)
         ON CONFLICT(node_id) DO UPDATE SET
            content = excluded.content,
            plain_text = excluded.plain_text,
            updated_at = CURRENT_TIMESTAMP;",
        (node_id, content, &normalized_text),
    )
    .map_err(|e| format!("Error actualizando contenido de escena: {}", e))?;

    // Update FTS5 index using normalized plain text for search.
    let _ = conn.execute("DELETE FROM fts_index WHERE id = ?1;", [node_id]);

    if let Err(err) = conn.execute(
        "INSERT INTO fts_index (id, title, content, type)
         VALUES (?1, (SELECT title FROM manuscript_nodes WHERE id = ?1), ?2, 'scene');",
        (node_id, &normalized_text),
    ) {
        eprintln!("No se pudo actualizar el índice de búsqueda: {}", err);
    }

    // Las entidades del universo que aparecen en la escena: se deducen del
    // texto y se guardan en la tabla de apariciones, que leen el corkboard, el
    // Lore Master y el arbol del manuscrito.
    update_appearances_for_scene(conn, universo, node_id, &normalized_text)?;

    // Registro de la actividad de escritura: palabras del día, sesión, minutos
    // estimados y escenas tocadas. Un fallo aquí no debe impedir guardar el
    // texto, así que el error se ignora.
    let _ = record_writing_activity(conn, node_id, count_words(&normalized_text) - previous_words);

    Ok(())
}

// ─── Scene revisions ────────────────────────────────────────────────────────
//
// Una revision es una copia inmutable del contenido de una escena en el
// momento en que se guardo. El contenido vivo sigue viviendo en
// `scene_contents`; las revisiones son historial y nunca se sobrescriben.
//
// La numeracion es correlativa POR ESCENA: empieza en 1 y no se renumera al
// borrar, de modo que el numero identifica siempre a la misma revision.

#[tauri::command]
pub fn merge_scenes(
    state: State<'_, AppState>,
    source_ids: Vec<String>,
    target_id: String,
) -> Result<ManuscriptNode, String> {
    let mut db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_mut().ok_or("No hay proyecto abierto")?;

    // Get target node info
    let target: ManuscriptNode = conn
        .query_row(
            "SELECT id, parent_id, title, type, sort_order, status, color, tags, synopsis, writing_goals, author_notes, created_at, updated_at
             FROM manuscript_nodes WHERE id = ?1;",
            [&target_id],
            |row| {
                Ok(ManuscriptNode {
                    id: row.get(0)?,
                    parent_id: row.get(1)?,
                    title: row.get(2)?,
                    r#type: row.get(3)?,
                    sort_order: row.get(4)?,
                    status: row.get(5)?,
                    color: row.get(6)?,
                    tags: row.get(7)?,
                    synopsis: row.get(8)?,
                    writing_goals: row.get(9)?,
                    author_notes: row.get(10)?,
                    created_at: row.get(11)?,
                    updated_at: row.get(12)?,
                })
            },
        )
        .map_err(|e| format!("Nodo objetivo no encontrado: {}", e))?;

    // Get target's original content first
    let (target_content, target_plain_text): (Option<String>, Option<String>) = conn
        .query_row(
            "SELECT content, plain_text FROM scene_contents WHERE node_id = ?1;",
            [&target_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .ok()
        .unwrap_or((None, None));

    // Start with target content
    let mut merged_content = target_content.unwrap_or_default();
    let mut merged_plain_text = target_plain_text.unwrap_or_default();

    // Append all source contents
    for source_id in source_ids.iter() {
        let content: Option<String> = conn
            .query_row(
                "SELECT content FROM scene_contents WHERE node_id = ?1;",
                [source_id],
                |row| row.get(0),
            )
            .ok();

        let plain_text: Option<String> = conn
            .query_row(
                "SELECT plain_text FROM scene_contents WHERE node_id = ?1;",
                [source_id],
                |row| row.get(0),
            )
            .ok();

        if let Some(content) = content {
            if !merged_content.is_empty() {
                merged_content.push('\n');
                merged_plain_text.push_str("\n\n");
            }
            merged_content.push_str(&content);
            if let Some(pt) = plain_text {
                merged_plain_text.push_str(&pt);
            }
        }
    }

    // Update target with merged content
    conn.execute(
        "INSERT INTO scene_contents (node_id, content, plain_text, updated_at)
         VALUES (?1, ?2, ?3, CURRENT_TIMESTAMP)
         ON CONFLICT(node_id) DO UPDATE SET
            content = excluded.content,
            plain_text = excluded.plain_text,
            updated_at = CURRENT_TIMESTAMP;",
        (&target_id, &merged_content, &merged_plain_text),
    )
    .map_err(|e| format!("Error actualizando contenido fusionado: {}", e))?;

    // Update FTS index
    let _ = conn.execute("DELETE FROM fts_index WHERE id = ?1;", [&target_id]);
    let _ = conn.execute(
        "INSERT INTO fts_index (id, title, content, type)
         VALUES (?1, ?2, ?3, 'scene');",
        (&target_id, &target.title, &merged_plain_text),
    );

    // Delete source nodes and their contents
    for source_id in &source_ids {
        if source_id != &target_id {
            conn.execute("DELETE FROM scene_contents WHERE node_id = ?1;", [source_id])
                .map_err(|e| format!("Error eliminando contenido source: {}", e))?;
            conn.execute("DELETE FROM manuscript_nodes WHERE id = ?1;", [source_id])
                .map_err(|e| format!("Error eliminando nodo source: {}", e))?;
        }
    }

    // El manuscrito ha cambiado de tamaño: el total de palabras se vuelve a
    // contar para que las métricas no se queden desfasadas.
    let _ = recalculate_total_words(conn);

    // Return updated target
    Ok(target)
}

#[tauri::command]
pub fn split_scene_at_cursor(
    state: State<'_, AppState>,
    node_id: String,
    cursor_position: usize,
) -> Result<Vec<ManuscriptNode>, String> {
    let mut db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_mut().ok_or("No hay proyecto abierto")?;

    // Get original content and metadata
    let (content, plain_text): (Option<String>, Option<String>) = conn
        .query_row(
            "SELECT content, plain_text FROM scene_contents WHERE node_id = ?1;",
            [&node_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .map_err(|e| format!("Contenido no encontrado: {}", e))?;

    let original_node: ManuscriptNode = conn
        .query_row(
            "SELECT id, parent_id, title, type, sort_order, status, color, tags, synopsis, writing_goals, author_notes, created_at, updated_at
             FROM manuscript_nodes WHERE id = ?1;",
            [&node_id],
            |row| {
                Ok(ManuscriptNode {
                    id: row.get(0)?,
                    parent_id: row.get(1)?,
                    title: row.get(2)?,
                    r#type: row.get(3)?,
                    sort_order: row.get(4)?,
                    status: row.get(5)?,
                    color: row.get(6)?,
                    tags: row.get(7)?,
                    synopsis: row.get(8)?,
                    writing_goals: row.get(9)?,
                    author_notes: row.get(10)?,
                    created_at: row.get(11)?,
                    updated_at: row.get(12)?,
                })
            },
        )
        .map_err(|e| format!("Nodo no encontrado: {}", e))?;

    let parent_id = original_node.parent_id.clone();
    let base_sort_order = original_node.sort_order;

    // El corte es en CARACTERES: el indice llega del frontend como numero de
    // caracteres y `String::split_at` trabaja con bytes, con lo que una `ñ` o
    // un emoji hacian que la aplicacion entrara en panic.
    let text = plain_text.unwrap_or_default();
    let (first_text, second_text) = cortar_en_char(&text, cursor_position);

    // El HTML se corta en el punto equivalente del texto plano, y las dos
    // partes quedan con las etiquetas equilibradas.
    let (first_content, second_content) = match content {
        Some(ref c) => {
            let offset = offset_html_de_texto_plano(c, cursor_position);
            cortar_html(c, offset)
        }
        None => (String::new(), String::new()),
    };

    conn.execute(
        "INSERT INTO scene_contents (node_id, content, plain_text, updated_at)
         VALUES (?1, ?2, ?3, CURRENT_TIMESTAMP)
         ON CONFLICT(node_id) DO UPDATE SET
            content = excluded.content,
            plain_text = excluded.plain_text,
            updated_at = CURRENT_TIMESTAMP;",
        (&node_id, &first_content, first_text),
    )
    .map_err(|e| format!("Error actualizando primera escena: {}", e))?;

    // Create second scene
    let second_id = Uuid::new_v4().to_string();
    let second_title = format!("{} (2)", original_node.title);

    conn.execute(
        "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order, status, color, tags, synopsis, writing_goals, author_notes, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);",
        (
            &second_id,
            &parent_id,
            &second_title,
            &original_node.r#type,
            base_sort_order.saturating_add(1),
            &original_node.status,
            &original_node.color,
            &original_node.tags,
            &original_node.synopsis,
            &original_node.writing_goals,
            &original_node.author_notes,
        ),
    )
    .map_err(|e| format!("Error creando segunda escena: {}", e))?;

    conn.execute(
        "INSERT INTO scene_contents (node_id, content, plain_text, updated_at)
         VALUES (?1, ?2, ?3, CURRENT_TIMESTAMP);",
        (&second_id, &second_content, second_text),
    )
    .map_err(|e| format!("Error creando contenido segunda escena: {}", e))?;

    // Update FTS for both
    let _ = conn.execute("DELETE FROM fts_index WHERE id = ?1;", [&node_id]);
    let _ = conn.execute(
        "INSERT INTO fts_index (id, title, content, type) VALUES (?1, ?2, ?3, 'scene');",
        (&node_id, &original_node.title, first_text),
    );
    let _ = conn.execute(
        "INSERT INTO fts_index (id, title, content, type) VALUES (?1, ?2, ?3, 'scene');",
        (&second_id, &second_title, second_text),
    );

    // Return both nodes
    let second_node = ManuscriptNode {
        id: second_id,
        parent_id,
        title: second_title,
        r#type: original_node.r#type.clone(),
        sort_order: base_sort_order.saturating_add(1),
        status: original_node.status.clone(),
        color: original_node.color.clone(),
        tags: original_node.tags.clone(),
        synopsis: original_node.synopsis.clone(),
        writing_goals: original_node.writing_goals.clone(),
        author_notes: original_node.author_notes.clone(),
        created_at: original_node.created_at.clone(),
        updated_at: original_node.updated_at.clone(),
    };

    // El manuscrito ha cambiado de tamaño: el total de palabras se vuelve a
    // contar para que las métricas no se queden desfasadas.
    let _ = recalculate_total_words(conn);

    Ok(vec![original_node, second_node])
}

#[tauri::command]
pub fn split_scene_by_selection(
    state: State<'_, AppState>,
    node_id: String,
    start: usize,
    end: usize,
) -> Result<Vec<ManuscriptNode>, String> {
    let mut db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_mut().ok_or("No hay proyecto abierto")?;

    // Get original content and metadata
    let (content, plain_text): (Option<String>, Option<String>) = conn
        .query_row(
            "SELECT content, plain_text FROM scene_contents WHERE node_id = ?1;",
            [&node_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .map_err(|e| format!("Contenido no encontrado: {}", e))?;

    let original_node: ManuscriptNode = conn
        .query_row(
            "SELECT id, parent_id, title, type, sort_order, status, color, tags, synopsis, writing_goals, author_notes, created_at, updated_at
             FROM manuscript_nodes WHERE id = ?1;",
            [&node_id],
            |row| {
                Ok(ManuscriptNode {
                    id: row.get(0)?,
                    parent_id: row.get(1)?,
                    title: row.get(2)?,
                    r#type: row.get(3)?,
                    sort_order: row.get(4)?,
                    status: row.get(5)?,
                    color: row.get(6)?,
                    tags: row.get(7)?,
                    synopsis: row.get(8)?,
                    writing_goals: row.get(9)?,
                    author_notes: row.get(10)?,
                    created_at: row.get(11)?,
                    updated_at: row.get(12)?,
                })
            },
        )
        .map_err(|e| format!("Nodo no encontrado: {}", e))?;

    let parent_id = original_node.parent_id.clone();
    let base_sort_order = original_node.sort_order;

    let text = plain_text.unwrap_or_default();
    // Los limites llegan del frontend sin validar. Una seleccion invertida
    // (`end` menor que `start`) hacia que `end - start` desbordara, y en
    // compilacion de release eso envolvia a un numero enorme y duplicaba el
    // manuscrito entero en la segunda escena.
    if end < start {
        return Err("La seleccion es invalida".to_string());
    }
    let caracteres = text.chars().count();
    let start_idx = start.min(caracteres);
    let end_idx = end.min(caracteres);

    // El corte es en CARACTERES: `String::split_at` trabaja con bytes y
    // entraba en panic con el primer caracter acentuado.
    let (before_text, rest) = cortar_en_char(&text, start_idx);
    let (selected_text, after_text) = cortar_en_char(rest, end_idx - start_idx);

    // El HTML se corta en los puntos equivalentes del texto plano, y cada
    // parte queda con las etiquetas equilibradas.
    let (first_content, second_content, third_content) = match content {
        Some(ref c) => {
            let offset_inicio = offset_html_de_texto_plano(c, start_idx);
            let offset_fin = offset_html_de_texto_plano(c, end_idx);
            let (primera, resto) = cortar_html(c, offset_inicio);
            let (segunda, tercera) = cortar_html(&resto, offset_fin - offset_inicio);
            (primera, segunda, tercera)
        }
        None => (String::new(), String::new(), String::new()),
    };

    conn.execute(
        "INSERT INTO scene_contents (node_id, content, plain_text, updated_at)
         VALUES (?1, ?2, ?3, CURRENT_TIMESTAMP)
         ON CONFLICT(node_id) DO UPDATE SET
            content = excluded.content,
            plain_text = excluded.plain_text,
            updated_at = CURRENT_TIMESTAMP;",
        (&node_id, &first_content, before_text),
    )
    .map_err(|e| format!("Error actualizando primera escena: {}", e))?;

    // Second scene (selection)
    let second_id = Uuid::new_v4().to_string();
    let second_title = format!("{} (2)", original_node.title);

    conn.execute(
        "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order, status, color, tags, synopsis, writing_goals, author_notes, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);",
        (
            &second_id,
            &parent_id,
            &second_title,
            &original_node.r#type,
            base_sort_order.saturating_add(1),
            &original_node.status,
            &original_node.color,
            &original_node.tags,
            &original_node.synopsis,
            &original_node.writing_goals,
            &original_node.author_notes,
        ),
    )
    .map_err(|e| format!("Error creando segunda escena: {}", e))?;

    conn.execute(
        "INSERT INTO scene_contents (node_id, content, plain_text, updated_at)
         VALUES (?1, ?2, ?3, CURRENT_TIMESTAMP);",
        (&second_id, &second_content, selected_text),
    )
    .map_err(|e| format!("Error creando contenido segunda escena: {}", e))?;

    // Third scene (after selection) - if there's content after
    let third_id = if !after_text.is_empty() {
        let id = Uuid::new_v4().to_string();
        let third_title = format!("{} (3)", original_node.title);

        conn.execute(
            "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order, status, color, tags, synopsis, writing_goals, author_notes, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);",
            (
                &id,
                &parent_id,
                &third_title,
                &original_node.r#type,
                base_sort_order.saturating_add(2),
                &original_node.status,
                &original_node.color,
                &original_node.tags,
                &original_node.synopsis,
                &original_node.writing_goals,
                &original_node.author_notes,
            ),
        )
        .map_err(|e| format!("Error creando tercera escena: {}", e))?;

        conn.execute(
            "INSERT INTO scene_contents (node_id, content, plain_text, updated_at)
             VALUES (?1, ?2, ?3, CURRENT_TIMESTAMP);",
            (&id, &third_content, after_text),
        )
        .map_err(|e| format!("Error creando contenido tercera escena: {}", e))?;

        Some(ManuscriptNode {
            id: id.clone(),
            parent_id: parent_id.clone(),
            title: third_title,
            r#type: original_node.r#type.clone(),
            sort_order: base_sort_order.saturating_add(2),
            status: original_node.status.clone(),
            color: original_node.color.clone(),
            tags: original_node.tags.clone(),
            synopsis: original_node.synopsis.clone(),
            writing_goals: original_node.writing_goals.clone(),
            author_notes: original_node.author_notes.clone(),
            created_at: original_node.created_at.clone(),
            updated_at: original_node.updated_at.clone(),
        })
    } else {
        None
    };

    // Update FTS
    let _ = conn.execute("DELETE FROM fts_index WHERE id = ?1;", [&node_id]);
    let _ = conn.execute(
        "INSERT INTO fts_index (id, title, content, type) VALUES (?1, ?2, ?3, 'scene');",
        (&node_id, &original_node.title, before_text),
    );
    let _ = conn.execute(
        "INSERT INTO fts_index (id, title, content, type) VALUES (?1, ?2, ?3, 'scene');",
        (&second_id, &second_title, selected_text),
    );
    if let Some(ref third) = third_id {
        let _ = conn.execute(
            "INSERT INTO fts_index (id, title, content, type) VALUES (?1, ?2, ?3, 'scene');",
            (&third.id, &third.title, after_text),
        );
    }

    // Return nodes
    let second_node = ManuscriptNode {
        id: second_id,
        parent_id,
        title: second_title,
        r#type: original_node.r#type.clone(),
        sort_order: base_sort_order.saturating_add(1),
        status: original_node.status.clone(),
        color: original_node.color.clone(),
        tags: original_node.tags.clone(),
        synopsis: original_node.synopsis.clone(),
        writing_goals: original_node.writing_goals.clone(),
        author_notes: original_node.author_notes.clone(),
        created_at: original_node.created_at.clone(),
        updated_at: original_node.updated_at.clone(),
    };

    let mut result = vec![original_node, second_node];
    if let Some(third) = third_id {
        result.push(third);
    }

    // El manuscrito ha cambiado de tamaño: el total de palabras se vuelve a
    // contar para que las métricas no se queden desfasadas.
    let _ = recalculate_total_words(conn);

    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cortar_en_char_no_entra_en_panic_con_acentos() {
        // "El niño": la `ñ` ocupa 2 bytes UTF-8, asi que el indice 4 (justo
        // detras de la `n`) cae en medio del caracter y `String::split_at`
        // entraria en panic.
        let texto = "El niño";
        let (primera, segunda) = cortar_en_char(texto, 4);
        assert_eq!(primera, "El n");
        assert_eq!(segunda, "iño");
    }

    #[test]
    fn cortar_en_char_soporta_emoji() {
        let texto = "Hola 🌍 mundo";
        let (primera, segunda) = cortar_en_char(texto, 5);
        assert_eq!(primera, "Hola ");
        assert_eq!(segunda, "🌍 mundo");
    }

    #[test]
    fn cortar_en_char_con_indice_fuera_de_rango_no_entra_en_panic() {
        let texto = "corto";
        let (primera, segunda) = cortar_en_char(texto, 999);
        assert_eq!(primera, "corto");
        assert_eq!(segunda, "");
    }

    #[test]
    fn el_texto_plano_sigue_al_html() {
        // El texto plano se construye reemplazando cada etiqueta por un
        // espacio, asi que el indice 0 es el primer caracter visible.
        let html = "<p>Hola mundo</p>";
        assert_eq!(offset_html_de_texto_plano(html, 0), html.find("Hola").unwrap());
        // "mundo" es el indice 5 del texto plano: el espacio de `<p>` mas el
        // espacio inicial del recorte.
        assert_eq!(offset_html_de_texto_plano(html, 5), html.find("mundo").unwrap());
    }

    #[test]
    fn cortar_html_cierra_lo_que_queda_abierto() {
        let html = "<p>Hola <em>mun";
        let (primera, segunda) = cortar_html(html, html.len());
        // La primera parte cierra lo que queda abierto.
        assert_eq!(primera, "<p>Hola <em>mun</em></p>");
        // Y la segunda lo reabre, para que sea un bloque valido por si solo.
        assert_eq!(segunda, "<p><em>");
    }
}
