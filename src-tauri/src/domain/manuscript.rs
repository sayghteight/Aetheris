//! Estructura del manuscrito: nodos, capitulos y escenas.

use serde::{Serialize, Deserialize};

#[derive(Serialize, Deserialize, Clone)]
pub struct ManuscriptNode {
    pub id: String,
    pub parent_id: Option<String>,
    pub title: String,
    pub r#type: String, // 'part', 'chapter', 'scene', 'folder'
    pub sort_order: i32,
    pub status: String, // 'draft', 'review', 'final'
    pub color: Option<String>,
    pub tags: Option<String>,
    pub synopsis: Option<String>,
    pub writing_goals: Option<String>,
    pub author_notes: Option<String>,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct ChapterInfo {
    pub id: String,
    pub title: String,
    pub sort_order: i32,
    pub part_id: Option<String>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct SceneInfo {
    pub id: String,
    pub title: String,
    pub sort_order: i32,
    pub parent_id: String,
}

/// El sitio de un nodo en el arbol.
///
/// Es lo que se guarda para poder devolver las cosas a su sitio: con la
/// posicion de cada nodo se reconstruye el arbol entero.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct NodeOrder {
    pub id: String,
    pub parent_id: Option<String>,
    pub sort_order: i32,
}
