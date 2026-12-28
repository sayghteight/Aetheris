//! Ajustes de la aplicacion, estado del espacio de trabajo y de las pestanas.

use serde::{Serialize, Deserialize};

/// Ajustes de la aplicacion (no de la novela).
///
/// Se guardan en `app_settings.json`, dentro del directorio de configuracion,
/// para que apliquen a toda la aplicacion con independencia del proyecto
/// abierto.
#[derive(Serialize, Deserialize, Clone)]
#[serde(default, rename_all = "camelCase")]
// En Android el tamano de la ventana no se restaura, asi que estos ajustes no
// se leen alli.
#[cfg_attr(target_os = "android", allow(dead_code))]
pub struct AppSettings {
    /// Tema de la interfaz: midnight | aurora | noir | light
    pub theme: String,
    /// Idioma de la interfaz: es | en
    pub language: String,
    /// Ancho de la ventana en pixeles logicos.
    pub window_width: u32,
    /// Alto de la ventana en pixeles logicos.
    pub window_height: u32,
    /// Si la ventana se abre maximizada.
    pub window_maximized: bool,
    /// Si la ventana esta en pantalla completa.
    pub window_fullscreen: bool,
    /// Si se restaura el tamano guardado al arrancar.
    pub restore_window_on_start: bool,
    /// Si se abre el ultimo proyecto al arrancar.
    pub open_last_project_on_start: bool,
    /// Si se pide confirmacion antes de cerrar la aplicacion.
    pub confirm_before_close: bool,
    /// Zoom de la interfaz (1 = 100 %).
    pub interface_zoom: f64,
    /// Si la ventana se mantiene siempre encima.
    pub always_on_top: bool,
    /// Si la ventana se puede redimensionar.
    pub resizable: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "midnight".to_string(),
            language: "es".to_string(),
            window_width: 1280,
            window_height: 800,
            window_maximized: false,
            window_fullscreen: false,
            restore_window_on_start: true,
            open_last_project_on_start: false,
            confirm_before_close: false,
            interface_zoom: 1.0,
            always_on_top: false,
            resizable: true,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Default)]
pub struct WorkspaceState {
    pub sidebar_expanded: bool,
    pub right_panel_expanded: bool,
    pub sidebar_width: i32,
    pub right_panel_width: i32,
    pub active_view: String,
    pub active_scene_id: Option<String>,
    pub expanded_node_ids: Vec<String>,
    pub tree_scroll_position: i32,
    pub editor_scroll_position: i32,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct TabData {
    pub id: String,
    pub tab_type: String,
    pub title: String,
    pub icon: Option<String>,
    pub resource_id: Option<String>,
    pub is_modified: bool,
    pub state: Option<String>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct RecentlyClosedTab {
    pub tab: TabData,
    pub closed_at: i64,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct TabState {
    pub tabs: Vec<TabData>,
    pub active_tab_id: Option<String>,
    pub recently_closed_tabs: Vec<RecentlyClosedTab>,
}
