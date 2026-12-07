//! Seguimiento de personajes: en que escenas aparece cada uno.

use serde::{Serialize, Deserialize};

#[derive(Serialize, Deserialize, Clone)]
pub struct CharacterTrackingData {
    pub character_id: String,
    pub character_name: String,
    pub character_status: String,  // "alive", "dead", "missing"
    pub total_appearances: i32,
    pub chapter_ids: Vec<String>,
    pub scene_ids: Vec<String>,
    pub first_chapter_index: i32,
    pub last_chapter_index: i32,
    pub first_appearance: Option<String>,
    pub last_appearance: Option<String>,
    pub appearance_percentage: f64,
}
