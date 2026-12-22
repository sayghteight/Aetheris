//! Datos del proyecto: metadatos, ajustes, progreso y proyectos recientes.

use serde::{Serialize, Deserialize};

#[derive(Serialize, Deserialize, Clone)]
pub struct ProjectMetadata {
    pub id: String,
    pub title: String,
    pub author: Option<String>,
    pub description: Option<String>,
    pub genre: Option<String>,
    pub synopsis: Option<String>,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
}

/// Lo que hay que actualizar en un proyecto con una base de datos antigua.
///
/// La lee el frontend antes de abrir la novela, para poder contarle a la
/// autora lo que va a pasar en lugar de cambiarle el proyecto por sorpresa.
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct MigrationInfo {
    /// Si el proyecto necesita una migracion.
    pub needed: bool,
    /// Version del esquema que tiene ahora el proyecto.
    pub from_version: i32,
    /// Version a la que se va a llevar.
    pub to_version: i32,
    /// Entidades del universo que tiene la novela.
    pub entries: i32,
    /// Escenas del manuscrito.
    pub scenes: i32,
    /// Apariciones que se van a mover a la tabla nueva.
    pub appearances: i32,
    /// Apariciones de personajes.
    pub characters: i32,
    /// Apariciones de lugares.
    pub locations: i32,
    /// Lineas narrativas asignadas a escenas.
    pub plotlines: i32,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(default)]
pub struct ProjectSettings {
    pub theme: String,
    pub focus_mode: String,
    pub auto_save_enabled: bool,
    pub auto_save_interval_minutes: i64,
    pub language: String,
    pub writing_style: String,
    pub updated_at: Option<String>,
    pub centered_writing_mode: bool,
    pub centered_writing_position: i64,
}

/// Valores por defecto de los ajustes de la novela.
///
/// El struct acepta `#[serde(default)]`: los ajustes que ya no existen en la
/// base de datos (tema, idioma, estilo) se completan con estos valores en vez
/// de fallar la deserializacion, de modo que el cliente puede enviar solo los
/// campos que de verdad usa.
///
/// Los ajustes de aplicacion (tema, tipografia, corrector ortografico) no
/// estan aqui: viven en el store de la aplicacion, en `app_settings.json`.
impl Default for ProjectSettings {
    fn default() -> Self {
        Self {
            theme: "midnight".to_string(),
            focus_mode: "standard".to_string(),
            auto_save_enabled: true,
            auto_save_interval_minutes: 5,
            language: "es".to_string(),
            writing_style: "creative".to_string(),
            updated_at: None,
            centered_writing_mode: false,
            centered_writing_position: 50,
        }
    }
}

#[derive(Serialize, Deserialize, Clone)]
pub struct RecentProject {
    pub path: String,
    pub title: String,
    pub author: Option<String>,
    pub genre: Option<String>,
    pub last_opened: String,
    /// Que es esta entrada: `novel` para una novela y `saga` para una saga.
    ///
    /// Las entradas que ya estaban guardadas no tienen este campo y se
    /// cuentan como novelas.
    #[serde(default)]
    pub kind: String,
}

/// Progreso de escritura de un proyecto cerrado.
///
/// La biblioteca lo usa para la tarjeta "Continuar donde lo dejaste": cuantas
/// escenas lleva escritas y en cual se estaba trabajando la ultima vez.
#[derive(Serialize, Deserialize, Clone, Default)]
pub struct ProjectProgress {
    /// Titulo de la ultima escena en la que se estaba trabajando.
    pub last_scene_title: Option<String>,
    /// Numero total de escenas del manuscrito.
    pub scenes_total: u32,
    /// Escenas que ya tienen contenido.
    pub scenes_written: u32,
}
