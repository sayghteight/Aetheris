//! Corkboard: la vision panoramica de la historia.
//!
//! El corkboard no guarda datos propios: lee el manuscrito (nodos, sinopsis,
//! palabras) y lo cruza con las entidades del universo y con las etiquetas que
//! el escritor ha puesto. Todo lo que sale de aqui se puede volver a escribir
//! en su sitio de origen.

use serde::{Serialize, Deserialize};

/// Una entidad del universo que aparece en una escena.
///
/// Puede ser de cualquier tipo: un personaje, un lugar, una faccion, una
/// linea narrativa. El color lo pone el tipo de la entidad.
#[derive(Serialize, Deserialize, Clone)]
pub struct CorkboardEntity {
    pub id: String,
    pub name: String,
    /// Color del tipo de entidad, para pintar el chip.
    pub color: String,
    /// Tipo de entidad: `character`, `location`, `plotline`...
    pub entry_type: String,
    /// Como se ha establecido la aparicion: `mention` (deducida del texto) o
    /// `manual` (marcada por la autora).
    pub kind: String,
}

/// Un tipo de entidad del universo.
///
/// El tablero los necesita para saber como se llama cada grupo y de que
/// color se pinta.
#[derive(Serialize, Deserialize, Clone)]
pub struct CorkboardEntityType {
    pub id: String,
    pub name_es: String,
    pub name_en: String,
    pub color: String,
}

/// Una etiqueta del manuscrito. El color lo pone el escritor al crearla.
#[derive(Serialize, Deserialize, Clone)]
pub struct CorkboardTag {
    pub id: String,
    pub name: String,
    pub color: String,
}

/// Una escena del manuscrito, vista como tarjeta.
#[derive(Serialize, Deserialize, Clone)]
pub struct CorkboardCard {
    pub id: String,
    pub title: String,
    /// Sinopsis de la escena. Es el mismo campo que edita el manuscrito.
    pub synopsis: Option<String>,
    /// Estado de trabajo: `draft`, `review` o `final`.
    pub status: String,
    /// Palas que tiene la escena ahora mismo.
    pub words: i64,
    /// Numero de escena dentro de su capitulo (1.1, 1.2...).
    pub number: String,
    pub chapter_id: Option<String>,
    pub chapter_title: Option<String>,
    pub part_id: Option<String>,
    pub part_title: Option<String>,
    /// Nodo al que cuelga la escena. Es el sitio exacto al que se mueve si se
    /// arrastra otra escena sobre esta.
    pub parent_id: Option<String>,
    /// Orden de la escena dentro de su padre.
    pub order: i32,
    pub tags: Vec<CorkboardTag>,
    /// Todas las entidades del universo que aparecen en la escena.
    pub entities: Vec<CorkboardEntity>,
    /// Avisos sobre la escena. Ver `WARNINGS` en el modulo de comandos.
    pub warnings: Vec<String>,
}

/// Todo lo que el tablero necesita para pintarse, en una sola llamada.
#[derive(Serialize, Deserialize, Clone)]
pub struct CorkboardData {
    pub cards: Vec<CorkboardCard>,
    pub total_words: i64,
    pub total_scenes: i64,
    /// Todas las etiquetas del manuscrito, para el filtro y el boton de crear.
    pub tags: Vec<CorkboardTag>,
    /// Todas las entidades del universo, para el filtro y para marcar una
    /// entidad en una escena a mano.
    pub entities: Vec<CorkboardEntity>,
    /// Los tipos de entidad, con su nombre y su color.
    pub entity_types: Vec<CorkboardEntityType>,
}
