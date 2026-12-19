//! Lore: entidades, relaciones y apariciones de una escena.

use serde::{Serialize, Deserialize};

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct EntityAppearance {
    pub chapter_title: String,
    pub scene_title: String,
    pub scene_id: String,
}

/// Entidad del universo detectada dentro de una escena.
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SceneEntity {
    pub id: String,
    pub name: String,
    pub entry_type: String,
}

/// Apariciones de las entidades del universo en el manuscrito.
///
/// Se leen de la tabla de apariciones, que se recalcula al guardar cada
/// escena: por un lado las escenas en las que aparece cada entidad (para la
/// ficha del Lore Master) y por otro las entidades que aparecen en cada
/// escena (para las etiquetas del arbol del manuscrito).
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct LoreAppearances {
    /// entity_id -> escenas (capitulo y escena) donde se menciona.
    pub by_entity: std::collections::HashMap<String, Vec<EntityAppearance>>,
    /// scene_id -> entidades mencionadas en esa escena.
    pub by_scene: std::collections::HashMap<String, Vec<SceneEntity>>,
}
