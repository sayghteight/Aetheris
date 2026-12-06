//! Recursos adjuntos al proyecto (imagenes, archivos).

use serde::{Serialize, Deserialize};

#[derive(Serialize, Deserialize, Clone)]
pub struct ProjectAsset {
    pub id: String,
    pub filename: String,
    pub mime_type: String,
    pub data: Vec<u8>,
    pub created_at: String,
}
