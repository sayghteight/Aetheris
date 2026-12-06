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
