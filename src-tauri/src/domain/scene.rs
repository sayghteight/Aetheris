//! Revisiones de escena: la copia inmutable de un texto en un momento dado.

use serde::{Serialize, Deserialize};

/// Revision completa, con su contenido.
#[derive(Serialize, Deserialize, Clone)]
pub struct SceneRevision {
    pub id: String,
    pub node_id: String,
    pub revision_number: i64,
    pub label: Option<String>,
    pub content: String,
    pub plain_text: Option<String>,
    pub word_count: i64,
    pub created_at: Option<String>,
}

/// Revision sin contenido: es lo que se usa para pintar el historial sin
/// arrastrar el HTML completo de cada revision.
#[derive(Serialize, Deserialize, Clone)]
pub struct SceneRevisionMeta {
    pub id: String,
    pub node_id: String,
    pub revision_number: i64,
    pub label: Option<String>,
    pub word_count: i64,
    pub created_at: Option<String>,
    /// True cuando el contenido de la revision es exactamente el texto que hay
    /// ahora mismo en la escena: es la "version actual de trabajo".
    pub is_current: bool,
}
