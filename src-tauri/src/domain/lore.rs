//! Lore: entidades, relaciones y apariciones de una escena.

use serde::{Serialize, Deserialize};

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LoreEntity {
    pub id: String,
    pub name: String,
    pub entry_type: String,
    pub brief_description: Option<String>,
    pub category_name: String,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LoreRelation {
    pub source_id: String,
    pub source_name: String,
    pub target_id: String,
    pub target_name: String,
    pub relation_type: String,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct EntityAppearance {
    pub chapter_title: String,
    pub scene_title: String,
    pub scene_id: String,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LoreForScene {
    pub characters: Vec<LoreEntity>,
    pub locations: Vec<LoreEntity>,
    pub factions: Vec<LoreEntity>,
    pub items: Vec<LoreEntity>,
    pub events: Vec<LoreEntity>,
    pub relations: Vec<LoreRelation>,
    pub previous_appearances: std::collections::HashMap<String, Vec<EntityAppearance>>,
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
/// Se calcula de una sola pasada: por un lado las escenas en las que aparece
/// cada entidad (para la ficha del Lore Master) y por otro las entidades que
/// aparecen en cada escena (para las etiquetas del arbol del manuscrito).
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct LoreAppearances {
    /// entity_id -> escenas (capitulo y escena) donde se menciona.
    pub by_entity: std::collections::HashMap<String, Vec<EntityAppearance>>,
    /// scene_id -> entidades mencionadas en esa escena.
    pub by_scene: std::collections::HashMap<String, Vec<SceneEntity>>,
}
