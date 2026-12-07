//! Resultado de una busqueda global.

use serde::{Serialize, Deserialize};

#[derive(Serialize, Deserialize, Clone)]
pub struct SearchResult {
    pub id: String,
    pub title: String,
    pub snippet: String,
    pub rank: f64,
    #[serde(rename = "resultType")]
    pub result_type: String,  // "scene" | "universe"
    pub category: Option<String>,  // e.g. "character", "location" — null for scenes
    #[serde(rename = "categoryId")]
    pub category_id: Option<String>,  // category identifier for universe navigation
}
