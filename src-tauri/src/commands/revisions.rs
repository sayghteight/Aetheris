//! Historial de revisiones de cada escena.

use super::*;

// El conteo de palabras vive en `metrics::count_words`: lo comparten las
// revisiones y el registro de actividad de escritura.

/// Crea una revision a partir del contenido guardado de la escena.
///
/// El frontend se encarga de forzar el guardado pendiente antes de llamar a
/// este comando, de forma que la revision refleje exactamente lo que el
/// escritor tiene en pantalla.
#[tauri::command]
pub fn create_scene_revision(
    state: State<'_, AppState>,
    node_id: String,
    label: Option<String>,
) -> Result<SceneRevision, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    // El contenido se copia tal cual esta guardado: mismo formato (HTML) que
    // `scene_contents`, para que la revision se pueda abrir sin conversiones.
    let (content, plain_text): (String, Option<String>) = conn
        .query_row(
            "SELECT COALESCE(content, ''), plain_text FROM scene_contents WHERE node_id = ?1 LIMIT 1;",
            [&node_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap_or_else(|_| (String::new(), None));

    let plain_text = plain_text.unwrap_or_default();
    let word_count = count_words(&plain_text);

    let id = Uuid::new_v4().to_string();
    let created_at = chrono::Utc::now().to_rfc3339();
    let label = label
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty());

    // La transaccion asegura que el numero correlativo no se repita.
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("Error iniciando la transaccion: {}", e))?;

    let next_number: i64 = tx
        .query_row(
            "SELECT COALESCE(MAX(revision_number), 0) + 1 FROM scene_revisions WHERE node_id = ?1;",
            [&node_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("Error calculando el numero de revision: {}", e))?;

    tx.execute(
        "INSERT INTO scene_revisions (id, node_id, revision_number, label, content, plain_text, word_count, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8);",
        (&id, &node_id, next_number, &label, &content, &plain_text, word_count, &created_at),
    )
    .map_err(|e| format!("Error creando la revision: {}", e))?;

    tx.commit()
        .map_err(|e| format!("Error guardando la revision: {}", e))?;

    Ok(SceneRevision {
        id,
        node_id,
        revision_number: next_number,
        label,
        content,
        plain_text: Some(plain_text),
        word_count,
        created_at: Some(created_at),
    })
}

/// Lista las revisiones de una escena, de la mas reciente a la mas antigua.
#[tauri::command]
pub fn list_scene_revisions(
    state: State<'_, AppState>,
    node_id: String,
) -> Result<Vec<SceneRevisionMeta>, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    let mut stmt = conn
        .prepare(
            "SELECT r.id, r.node_id, r.revision_number, r.label, r.word_count, r.created_at,
                    (r.content = COALESCE((SELECT content FROM scene_contents WHERE node_id = r.node_id), '')) AS is_current
             FROM scene_revisions r WHERE r.node_id = ?1 ORDER BY r.revision_number DESC;",
        )
        .map_err(|e| e.to_string())?;

    let revisions = stmt
        .query_map([&node_id], |row| {
            Ok(SceneRevisionMeta {
                id: row.get(0)?,
                node_id: row.get(1)?,
                revision_number: row.get(2)?,
                label: row.get(3)?,
                word_count: row.get(4)?,
                created_at: row.get(5)?,
                is_current: row.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut result = Vec::new();
    for revision in revisions {
        result.push(revision.map_err(|e| e.to_string())?);
    }

    Ok(result)
}

/// Lista las revisiones de todas las escenas del proyecto.
///
/// Es lo que necesita la exportacion para ofrecer elegir una revision por
/// escena: el panel de exportacion no puede pedir el historial escena a
/// escena, asi que se trae todo de una vez.
#[tauri::command]
pub fn list_project_scene_revisions(
    state: State<'_, AppState>,
) -> Result<Vec<SceneRevisionMeta>, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    let mut stmt = conn
        .prepare(
            "SELECT r.id, r.node_id, r.revision_number, r.label, r.word_count, r.created_at,
                    (r.content = COALESCE((SELECT content FROM scene_contents WHERE node_id = r.node_id), '')) AS is_current
             FROM scene_revisions r ORDER BY r.node_id ASC, r.revision_number DESC;",
        )
        .map_err(|e| e.to_string())?;

    let revisions = stmt
        .query_map([], |row| {
            Ok(SceneRevisionMeta {
                id: row.get(0)?,
                node_id: row.get(1)?,
                revision_number: row.get(2)?,
                label: row.get(3)?,
                word_count: row.get(4)?,
                created_at: row.get(5)?,
                is_current: row.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut result = Vec::new();
    for revision in revisions {
        result.push(revision.map_err(|e| e.to_string())?);
    }

    Ok(result)
}

/// Devuelve una revision completa, con su contenido.
#[tauri::command]
pub fn get_scene_revision(
    state: State<'_, AppState>,
    id: String,
) -> Result<SceneRevision, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    conn.query_row(
        "SELECT id, node_id, revision_number, label, content, plain_text, word_count, created_at
         FROM scene_revisions WHERE id = ?1 LIMIT 1;",
        [&id],
        |row| {
            Ok(SceneRevision {
                id: row.get(0)?,
                node_id: row.get(1)?,
                revision_number: row.get(2)?,
                label: row.get(3)?,
                content: row.get(4)?,
                plain_text: row.get(5)?,
                word_count: row.get(6)?,
                created_at: row.get(7)?,
            })
        },
    )
    .map_err(|e| format!("Revision no encontrada: {}", e))
}

/// Devuelve el contenido de una revision concreta.
///
/// Esta es la funcion que usa el exportador. Hoy el exportador siempre pide
/// el contenido vivo, pero el punto de entrada ya permite elegir una revision
/// concreta para un capitulo, de modo que activar la seleccion de revisiones
/// durante la exportacion no obliga a reescribir la exportacion.
pub fn resolve_scene_content(
    conn: &Connection,
    node_id: &str,
    revision_id: Option<&str>,
) -> Result<String, String> {
    if let Some(revision_id) = revision_id {
        let content: Option<String> = conn
            .query_row(
                "SELECT content FROM scene_revisions WHERE id = ?1 AND node_id = ?2 LIMIT 1;",
                rusqlite::params![revision_id, node_id],
                |row| row.get(0),
            )
            .ok();

        if let Some(content) = content {
            return Ok(content);
        }
    }

    let content: Option<String> = conn
        .query_row(
            "SELECT content FROM scene_contents WHERE node_id = ?1 LIMIT 1;",
            [node_id],
            |row| row.get(0),
        )
        .ok();

    Ok(content.unwrap_or_default())
}

/// Restaura una revision: su contenido pasa a ser el contenido vivo de la
/// escena. Las revisiones no se tocan, de modo que la revision restaurada
/// sigue disponible en el historial.
///
/// La restauracion no esta expuesta todavia en la interfaz (el alcance actual
/// es consultar el historial), pero el comando queda disponible para activar
/// la restauracion sin tocar la estructura de datos.
#[tauri::command]
pub fn restore_scene_revision(
    state: State<'_, AppState>,
    id: String,
) -> Result<String, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    let universo = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => conn,
    };

    let (node_id, content, plain_text): (String, String, Option<String>) = conn
        .query_row(
            "SELECT node_id, content, plain_text FROM scene_revisions WHERE id = ?1 LIMIT 1;",
            [&id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .map_err(|e| format!("Revision no encontrada: {}", e))?;

    save_scene_content(conn, universo, &node_id, &content, &plain_text.unwrap_or_default())?;

    Ok(node_id)
}

/// Elimina una revision del historial.
///
/// Borrar una revision no renumera las demas: el numero correlativo identifica
/// siempre a la misma revision, aunque se haya eliminado alguna intermedia.
#[tauri::command]
pub fn delete_scene_revision(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    conn.execute("DELETE FROM scene_revisions WHERE id = ?1;", [&id])
        .map_err(|e| format!("Error eliminando la revision: {}", e))?;

    Ok(())
}
