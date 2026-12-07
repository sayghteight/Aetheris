//! Diccionario personal del corrector ortografico.

use serde::{Serialize, Deserialize};

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PersonalDictionaryWord {
    pub word: String,
    pub language: String,
    pub created_at: String,
}
