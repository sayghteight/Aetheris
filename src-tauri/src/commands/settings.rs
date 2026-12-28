//! Ajustes de la aplicacion, estado de las pestanas y del espacio de trabajo.

use super::*;

// En Android no hay ventana que dimensionar, asi que estos ajustes no se
// leen: el tamano guardado es cosa del escritorio.
#[cfg_attr(target_os = "android", allow(dead_code))]
fn get_app_settings_path() -> Result<PathBuf, String> {
    Ok(get_config_dir()?.join("app_settings.json"))
}

/// Lee los ajustes de la aplicacion del disco.
///
/// Un fichero ausente o corrupto no debe impedir abrir la app: en ese caso se
/// devuelven los valores por defecto.
///
/// La escritura la hace el comando generico `save_app_settings` con la clave
/// `app_settings`, que deja el fichero en esta misma ruta.
#[cfg_attr(target_os = "android", allow(dead_code))]
pub fn read_app_settings() -> AppSettings {
    let path = match get_app_settings_path() {
        Ok(path) => path,
        Err(_) => return AppSettings::default(),
    };

    if !path.exists() {
        return AppSettings::default();
    }

    fs::read_to_string(&path)
        .ok()
        .and_then(|contents| serde_json::from_str::<AppSettings>(&contents).ok())
        .unwrap_or_default()
}

/// Abre en el explorador de archivos una carpeta de la propia aplicacion.
///
/// El webview no recibe ninguna ruta: elige la carpeta por nombre y el backend
/// decide cual es. Es la unica forma de mantener la funcion sin conceder el
/// permiso `opener:allow-reveal-item-in-dir` al webview.
///
/// Ese permiso no se puede acotar con un alcance: a diferencia de
/// `open_url` y `open_path`, el comando `reveal_item_in_dir` del plugin no
/// consulta el alcance (`tauri-plugin-opener-2.7.3/src/commands.rs`), asi que
/// concederlo permitia preguntar por la existencia de cualquier ruta del
/// sistema. Con este comando, la superficie se limita a las dos carpetas que
/// la aplicacion puede mostrar.
#[tauri::command]
pub fn reveal_app_folder(
    state: State<'_, AppState>,
    folder: String,
) -> Result<(), String> {
    // En Android no hay un explorador de archivos al que abrir la carpeta, y
    // la carpeta de la aplicacion es privada: que la persona la vea en un
    // explorador no ayudaria de nada.
    #[cfg(target_os = "android")]
    {
        let _ = (&state, &folder);
        return Err(
            "En Android no se puede abrir la carpeta: los datos viven dentro de la aplicación"
                .to_string(),
        );
    }

    #[cfg(not(target_os = "android"))]
    {
        let path = match folder.as_str() {
            // La carpeta de datos de la aplicacion.
            "data" => get_config_dir()?,
            // La carpeta de copias de seguridad del proyecto abierto.
            "backups" => {
                let guard = state.project.lock().map_err(|_| "Error bloqueando estado")?;
                let ctx = guard.as_ref().ok_or("No hay proyecto abierto")?;
                crate::backup::project_backup_dir(ctx)?
            }
            _ => return Err(format!("Carpeta desconocida: {}", folder)),
        };

        tauri_plugin_opener::reveal_item_in_dir(&path)
            .map_err(|e| format!("No se pudo abrir la carpeta: {}", e))
    }
}

/// Permite el cierre de la ventana aunque este protegido.
///
/// El manejador de `CloseRequested` bloquea el cierre cuando el usuario ha
/// activado la confirmacion; esta marca lo deja pasar.
#[tauri::command]
pub fn close_window(window: tauri::Window) {
    ALLOW_CLOSE.store(true, Ordering::Relaxed);
    let _ = window.close();
}

/// Marca de cierre autorizado (ver `close_window`).
pub static ALLOW_CLOSE: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

#[tauri::command]
pub fn get_workspace_state(state: State<'_, AppState>) -> Result<WorkspaceState, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    let mut stmt = conn
        .prepare("SELECT data FROM workspace_state WHERE id = 'default' LIMIT 1;")
        .map_err(|e| e.to_string())?;

    let payload = stmt
        .query_row([], |row| row.get::<_, String>(0))
        .unwrap_or_else(|_| "{}".to_string());

    Ok(serde_json::from_str(&payload).unwrap_or_else(|_| WorkspaceState {
        sidebar_expanded: true,
        right_panel_expanded: true,
        sidebar_width: 256,
        right_panel_width: 320,
        active_view: "manuscript".to_string(),
        active_scene_id: None,
        expanded_node_ids: vec![],
        tree_scroll_position: 0,
        editor_scroll_position: 0,
    }))
}

#[tauri::command]
pub fn save_workspace_state(state: State<'_, AppState>, data: WorkspaceState) -> Result<(), String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    let payload = serde_json::to_string(&data).map_err(|e| format!("Error serializando: {}", e))?;

    conn.execute(
        "INSERT INTO workspace_state (id, data, updated_at)
         VALUES ('default', ?1, CURRENT_TIMESTAMP)
         ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = CURRENT_TIMESTAMP;",
        [&payload],
    )
    .map_err(|e| format!("Error guardando estado: {}", e))?;

    Ok(())
}

// ─── Lore Master Commands ─────────────────────────────────────────────────────────

/// Claves de fichero admitidas por el almacen generico de ajustes.
///
/// El frontend solo usa dos, y las dos son constantes suyas. Se admite
/// exactamente esa lista: la clave llega por el puente IPC, y sin esta
/// comprobacion un `..\\..` o una ruta absoluta permitiria leer o escribir
/// cualquier fichero `.json` del sistema a traves de este comando.
const CLAVES_AJUSTES: [&str; 2] = ["app_settings", "keyboard_shortcuts"];

/// Valida que la clave sea una de las conocidas.
///
/// Devuelve error si la clave no esta en la lista, en lugar de construir la
/// ruta: una ruta con `..` o absoluta cambia por completo el destino en
/// Windows.
fn sanitize_setting_key(key: &str) -> Result<&str, String> {
    if CLAVES_AJUSTES.contains(&key) {
        Ok(key)
    } else {
        Err(format!("Clave de ajustes no permitida: {}", key))
    }
}

#[tauri::command]
pub fn get_app_settings(key: String) -> Result<Option<String>, String> {
    let key = sanitize_setting_key(&key)?;
    let config_dir = get_config_dir()?;
    let file_path = config_dir.join(format!("{}.json", key));

    if !file_path.exists() {
        return Ok(None);
    }

    let content = fs::read_to_string(&file_path)
        .map_err(|e| format!("Error leyendo configuración: {}", e))?;

    Ok(Some(content))
}

#[tauri::command]
pub fn save_app_settings(key: String, value: String) -> Result<(), String> {
    let key = sanitize_setting_key(&key)?;
    let config_dir = get_config_dir()?;
    let file_path = config_dir.join(format!("{}.json", key));

    fs::write(&file_path, &value)
        .map_err(|e| format!("Error guardando configuración: {}", e))?;

    Ok(())
}

// ─── Search Commands ─────────────────────────────────────────────────────────

#[tauri::command]
pub fn get_tab_state() -> Result<TabState, String> {
    let config_dir = get_config_dir()?;
    let file_path = config_dir.join("tab_state.json");

    if !file_path.exists() {
        return Ok(TabState {
            tabs: vec![],
            active_tab_id: None,
            recently_closed_tabs: vec![],
        });
    }

    let content = fs::read_to_string(&file_path)
        .map_err(|e| format!("Error reading tab state: {}", e))?;

    serde_json::from_str(&content)
        .map_err(|e| format!("Error parsing tab state: {}", e))
}

#[tauri::command]
pub fn save_tab_state(data: TabState) -> Result<(), String> {
    let config_dir = get_config_dir()?;
    let file_path = config_dir.join("tab_state.json");

    let content = serde_json::to_string_pretty(&data)
        .map_err(|e| format!("Error serializing tab state: {}", e))?;

    fs::write(&file_path, content)
        .map_err(|e| format!("Error saving tab state: {}", e))
}

// ─── Character Tracking Commands ─────────────────────────────────────────────────
