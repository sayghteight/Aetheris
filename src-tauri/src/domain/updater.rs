//! Canales de actualizacion de la aplicacion y estado de las actualizaciones.
//!
//! Aqui solo viven las formas de los datos: que canal se esta mirando y que
//! se le puede contar al usuario sobre el. La logica esta en
//! `crate::commands::updater`.

use serde::{Deserialize, Serialize};

/// Canal por el que se buscan actualizaciones de la aplicacion.
///
/// - `stable`: la ultima version publicada que no es una pre-release.
/// - `beta`: la ultima version marcada como *Pre-release* en GitHub.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UpdateChannel {
    Stable,
    Beta,
}

impl UpdateChannel {
    /// Traduce el nombre del canal; `None` si no es ninguno de los dos.
    pub fn from_str(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "stable" => Some(UpdateChannel::Stable),
            "beta" => Some(UpdateChannel::Beta),
            _ => None,
        }
    }

    /// Nombre del canal, tal y como se guarda en los ajustes.
    pub fn as_str(&self) -> &'static str {
        match self {
            UpdateChannel::Stable => "stable",
            UpdateChannel::Beta => "beta",
        }
    }

    /// Si el canal busca versiones marcadas como pre-release.
    pub fn is_prerelease(&self) -> bool {
        matches!(self, UpdateChannel::Beta)
    }
}

/// Como va la actualizacion de la aplicacion en un canal concreto.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateInfo {
    /// Canal consultado: `stable` o `beta`.
    pub channel: String,
    /// Version que tiene instalada la aplicacion ahora mismo.
    pub current_version: String,
    /// Version mas reciente publicada en el canal, si la hay.
    pub latest_version: Option<String>,
    /// Si hay una version mas nueva que la instalada.
    pub available: bool,
    /// Si esa version se puede instalar desde la propia aplicacion.
    pub installable: bool,
    /// Si la version del canal es una pre-release.
    pub prerelease: bool,
    /// Notas de la version (el cuerpo de la release de GitHub).
    pub notes: Option<String>,
    /// Fecha de publicacion de la release.
    pub published_at: Option<String>,
    /// Pagina de la release en GitHub.
    pub release_url: Option<String>,
    /// Ultima version beta publicada, aunque el canal sea el estable.
    pub beta_version: Option<String>,
    /// Si hay una beta mas nueva que la version instalada.
    ///
    /// La ultima beta publicada puede ser mas antigua que la que hay
    /// instalada, cuando la version actual es una beta que todavia no se ha
    /// publicado: en ese caso no hay nada que ofrecer.
    pub beta_available: bool,
    /// Ultima version del canal estable, aunque el canal consultado sea el beta.
    pub stable_version: Option<String>,
    /// Si se puede volver a la version estable.
    ///
    /// Solo cuando la estable es mas antigua que la instalada: es el caso de
    /// quien esta en una beta y quiere volver a la ultima estable.
    pub revert_available: bool,
    /// Problema encontrado al comprobar, si lo hubo.
    pub error: Option<String>,
}

/// Progreso de la descarga de una actualizacion.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(target_os = "android", allow(dead_code))]
pub struct UpdateProgress {
    /// Bytes descargados hasta ahora.
    pub downloaded: u64,
    /// Bytes que ocupa el archivo, si se conoce.
    pub total: Option<u64>,
}
