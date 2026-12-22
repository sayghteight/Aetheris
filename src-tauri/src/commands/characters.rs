//! Seguimiento de personajes y sus apariciones.
//!
//! Las apariciones se leen de la tabla comun del universo: la misma que
//! cuentan el corkboard y el Lore Master. Aqui solo se miran las de los
//! personajes, que es lo que necesita la vista de seguimiento.

use super::*;
use crate::mentions::rebuild_appearances_in_conns;

/// El estado de vida de un personaje, que vive en el `metadata` de su entrada.
fn estado_del_personaje(metadata: Option<String>) -> String {
    metadata
        .and_then(|meta| serde_json::from_str::<serde_json::Value>(&meta).ok())
        .and_then(|meta| meta.get("status").and_then(|v| v.as_str()).map(String::from))
        .unwrap_or_else(|| "alive".to_string())
}

/// Los personajes del universo con sus apariciones.
///
/// El capitulo de cada aparicion se deduce de la escena: la tabla de
/// apariciones no guarda una copia del arbol, asi que no puede quedarse
/// desfasada cuando una escena cambia de sitio.
#[tauri::command]
pub fn get_character_tracking(state: State<'_, AppState>) -> Result<Vec<CharacterTrackingData>, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let conn = db_guard.as_ref().ok_or("No project open")?;
    let universo = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => conn,
    };

    character_tracking_impl(conn, universo)
}

/// El calculo del seguimiento, separado del comando para poder probarlo.
///
/// Los personajes son del universo —que puede estar en el archivo compartido
/// de la saga— y las apariciones son de la novela, donde estan las escenas.
pub fn character_tracking_impl(
    conn: &Connection,
    universo: &Connection,
) -> Result<Vec<CharacterTrackingData>, String> {
    // Los personajes del universo, con su estado.
    let mut char_stmt = universo
        .prepare("SELECT id, name, metadata FROM universe_entries WHERE entry_type = 'character' ORDER BY name ASC;")
        .map_err(|e| e.to_string())?;

    let characters: Vec<(String, String, String)> = char_stmt
        .query_map([], |row| {
            let id: String = row.get(0)?;
            let name: String = row.get(1)?;
            let metadata: Option<String> = row.get(2)?;
            Ok((id, name, estado_del_personaje(metadata)))
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    // Los capitulos del manuscrito, con su orden.
    let mut chapter_stmt = conn
        .prepare("SELECT id, title, sort_order FROM manuscript_nodes WHERE type = 'chapter' ORDER BY sort_order ASC;")
        .map_err(|e| e.to_string())?;

    let chapters: Vec<ChapterInfo> = chapter_stmt
        .query_map([], |row| {
            Ok(ChapterInfo {
                id: row.get(0)?,
                title: row.get(1)?,
                sort_order: row.get(2)?,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    let total_chapters = chapters.len() as f64;

    // Las apariciones de los personajes, con el capitulo de cada escena.
    let mut appear_stmt = conn
        .prepare(
            "SELECT a.entity_id, a.scene_id, a.updated_at,
                    COALESCE(
                      (SELECT c.id FROM manuscript_nodes c
                        WHERE c.id = (SELECT p.parent_id FROM manuscript_nodes p WHERE p.id = m.parent_id)
                          AND c.type = 'chapter'),
                      (SELECT c.id FROM manuscript_nodes c
                        WHERE c.id = m.parent_id AND c.type = 'chapter')
                    ) AS chapter_id
             FROM entity_appearances a
             JOIN manuscript_nodes m ON m.id = a.scene_id
             WHERE a.kind != 'excluded'
             ORDER BY a.updated_at ASC;",
        )
        .map_err(|e| e.to_string())?;

    let appearances: Vec<(String, String, String, Option<String>)> = appear_stmt
        .query_map([], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    let mut tracking_data = Vec::new();

    for (char_id, char_name, char_status) in characters {
        let suyas: Vec<&(String, String, String, Option<String>)> = appearances
            .iter()
            .filter(|(entity_id, _, _, _)| entity_id == &char_id)
            .collect();

        let total = suyas.len() as i32;

        let mut chapter_ids: Vec<String> = suyas
            .iter()
            .filter_map(|(_, _, _, chapter_id)| chapter_id.clone())
            .collect();
        chapter_ids.sort();
        chapter_ids.dedup();

        let mut scene_ids: Vec<String> = suyas.iter().map(|(_, scene_id, _, _)| scene_id.clone()).collect();
        scene_ids.sort();

        // Los indices de capitulo, para saber entre cuales aparece el
        // personaje.
        let mut chapter_indices: Vec<i32> = chapter_ids
            .iter()
            .filter_map(|chapter_id| chapters.iter().find(|c| &c.id == chapter_id))
            .map(|c| c.sort_order)
            .collect();
        chapter_indices.sort();

        let first_chapter_index = chapter_indices.first().copied().unwrap_or(-1);
        let last_chapter_index = chapter_indices.last().copied().unwrap_or(-1);

        // La primera y la ultima vez que aparece, por fecha.
        let first_appearance = suyas.first().map(|(_, _, date, _)| date.clone());
        let last_appearance = suyas.last().map(|(_, _, date, _)| date.clone());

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

/// Vuelve a buscar en el texto de las escenas las entidades que aparecen.
///
/// Lo necesitan los proyectos cuyo texto se escribio antes de que existiera
/// la tabla de apariciones.
#[tauri::command]
pub fn rebuild_character_tracking(state: State<'_, AppState>) -> Result<Vec<CharacterTrackingData>, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let conn = db_guard.as_ref().ok_or("No project open")?;
    let universo = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => conn,
    };

    rebuild_appearances_in_conns(conn, universo)?;

    character_tracking_impl(conn, universo)
}

#[tauri::command]
pub fn get_chapters_info(state: State<'_, AppState>) -> Result<Vec<ChapterInfo>, String> {
    let db_guard = state.db.lock().map_err(|_| "Error locking state")?;
    let conn = db_guard.as_ref().ok_or("No project open")?;

    let mut stmt = conn
        .prepare("SELECT id, title, sort_order FROM manuscript_nodes WHERE type = 'chapter' ORDER BY sort_order ASC;")
        .map_err(|e| e.to_string())?;

    let chapters = stmt
        .query_map([], |row| {
            Ok(ChapterInfo {
                id: row.get(0)?,
                title: row.get(1)?,
                sort_order: row.get(2)?,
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
             INNER JOIN entity_appearances a ON m.id = a.scene_id
             WHERE a.entity_id = ?1 AND a.kind != 'excluded'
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
