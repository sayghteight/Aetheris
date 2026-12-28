//! Recursos adjuntos al proyecto.

use std::io::Read;

use super::*;

/// Lee un archivo local que la persona ha elegido en un dialogo nativo.
///
/// El frontend usa esto para subir una imagen al proyecto. Se lee desde Rust
/// y no con el plugin `fs` a proposito: asi el webview no necesita ninguna
/// capacidad de leer el disco (el plugin `fs` concedia lectura recursiva de
/// `%APPDATA%` y `%LOCALAPPDATA%`), y el backend puede comprobar que el
/// archivo es una imagen y que no es enorme antes de cargarlo en memoria.
///
/// En Android el dialogo devuelve un URI `content://` en vez de una ruta, asi
/// que la lectura la hace el plugin `fs`, que sabe convertirlo en un
/// descriptor de archivo.
#[tauri::command]
pub fn read_local_asset(app: tauri::AppHandle, path: String) -> Result<Vec<u8>, String> {
    let extension = crate::filepick::extension_del_archivo(&app, &path);

    if !["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"].contains(&extension.as_str()) {
        return Err("Tipo de archivo no permitido".to_string());
    }

    let mut archivo = crate::filepick::abrir_para_leer(
        &app,
        &crate::filepick::como_file_path(&path),
    )?;

    let mut datos = Vec::new();
    archivo
        .read_to_end(&mut datos)
        .map_err(|e| format!("No se pudo leer el archivo: {}", e))?;

    if datos.len() > 32 * 1024 * 1024 {
        return Err("El archivo supera el limite de 32 MB".to_string());
    }

    Ok(datos)
}

#[tauri::command]
pub fn upload_asset(
    state: State<'_, AppState>,
    filename: String,
    mime_type: String,
    data: Vec<u8>,
) -> Result<ProjectAsset, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // Los adjuntos son del universo: las imagenes de las entradas y de los
    // bloques viven con el, en el archivo de la saga si la novela es de una.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    let id = Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();

    conn.execute(
        "INSERT INTO project_assets (id, filename, mime_type, data, created_at) VALUES (?1, ?2, ?3, ?4, ?5);",
        (&id, &filename, &mime_type, &data, &now),
    )
    .map_err(|e| format!("Error guardando asset: {}", e))?;

    Ok(ProjectAsset {
        id,
        filename,
        mime_type,
        data,
        created_at: now,
    })
}

#[tauri::command]
pub fn get_asset(state: State<'_, AppState>, id: String) -> Result<Option<ProjectAsset>, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // Los adjuntos son del universo: las imagenes de las entradas y de los
    // bloques viven con el, en el archivo de la saga si la novela es de una.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    let mut stmt = conn
        .prepare("SELECT id, filename, mime_type, data, created_at FROM project_assets WHERE id = ?1;")
        .map_err(|e| e.to_string())?;

    let result = stmt.query_row([&id], |row| {
        Ok(ProjectAsset {
            id: row.get(0)?,
            filename: row.get(1)?,
            mime_type: row.get(2)?,
            data: row.get(3)?,
            created_at: row.get(4)?,
        })
    });

    match result {
        Ok(asset) => Ok(Some(asset)),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(format!("Error consultando asset: {}", e)),
    }
}
