//! Universo: entradas, categorias, bloques y relaciones.

use serde::{Serialize, Deserialize};

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct UniverseEntry {
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub entry_type: String,
    #[serde(rename = "parentId")]
    pub parent_id: Option<String>,
    pub content: String,
    #[serde(rename = "createdAt")]
    pub created_at: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct UniverseCategory {
    pub id: String,
    pub name: String,
    pub description: String,
    pub entries: Vec<UniverseEntry>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WikiCategory {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub icon: Option<String>,
    pub color: Option<String>,
    pub sort_order: i32,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WikiEntryType {
    pub id: String,
    pub name_es: String,
    pub name_en: String,
    pub icon: String,
    pub color: String,
    /// Si se busca este tipo de entidad en el texto de las escenas.
    ///
    /// Las lineas narrativas no se buscan: a que trama pertenece una escena
    /// lo decide la autora, no lo que se nombra en ella.
    #[serde(default)]
    pub detect_mentions: bool,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WikiEntry {
    pub id: String,
    pub category_id: String,
    pub entry_type: String,
    pub name: String,
    pub brief_description: Option<String>,
    pub icon: Option<String>,
    pub cover_image_id: Option<String>,
    pub is_featured: bool,
    pub tags: Vec<String>,
    pub metadata: serde_json::Value,
    /// Otras formas de escribir el nombre: apodos, titulos, otras lenguas.
    ///
    /// Se buscan en el texto junto al nombre, para que la entidad aparezca
    /// en la escena en la que se la nombra de otra manera.
    #[serde(default)]
    pub aliases: Vec<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WikiBlock {
    pub id: String,
    pub entry_id: String,
    /// Orden del bloque dentro de la entrada.
    pub block_order: i32,
    pub block_type: String,
    pub content: serde_json::Value,
    /// Ancho que ocupa el bloque: 'full', 'half' o 'third'.
    pub width: String,
    /// Titulo del bloque: lo que aparece encima de su contenido.
    ///
    /// Es opcional: un bloque puede no tener titulo, que es lo que pasa con
    /// los que ya existian antes de que existiera esta columna.
    #[serde(default)]
    pub title: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WikiRelation {
    pub id: String,
    pub source_entry_id: String,
    pub target_entry_id: String,
    pub relation_type: String,
    pub description: Option<String>,
    pub created_at: String,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WikiData {
    pub categories: Vec<WikiCategory>,
    pub entry_types: Vec<WikiEntryType>,
    pub entries: Vec<WikiEntry>,
    pub blocks: Vec<WikiBlock>,
    pub relations: Vec<WikiRelation>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WikiEntryWithBlocks {
    pub entry: WikiEntry,
    pub blocks: Vec<WikiBlock>,
    pub relations: Vec<WikiRelation>,
}
