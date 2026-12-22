//! Datos de las sagas.
//!
//! Una saga es un contenedor de novelas: una carpeta con un manifiesto
//! (`saga.json`) y dentro los archivos `.aer` de las novelas que la forman.
//! Cada novela sigue siendo un proyecto completo e independiente, asi que aqui
//! solo se guarda la lista de las que cuelgan de la saga y el orden en el que
//! se muestran.
//!
//! Ademas, la saga tiene un archivo propio (`saga.aer`) con lo que comparten
//! todas sus novelas: el universo, la linea temporal y los calendarios. Asi una
//! entidad, un evento o un calendario escritos en una novela se ven en las
//! demas, que es lo que hace que la saga sea un unico mundo.

use serde::{Serialize, Deserialize};

use super::timeline::{CustomCalendar, TimelineEvent};

/// Una saga con las novelas que la componen.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Saga {
    pub id: String,
    pub title: String,
    pub author: Option<String>,
    pub description: Option<String>,
    pub genre: Option<String>,
    pub synopsis: Option<String>,
    /// Ruta de la carpeta que contiene la saga.
    pub path: String,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
    /// Las novelas de la saga, en el orden en el que se muestran.
    pub novels: Vec<SagaNovel>,
}

/// Una novela que pertenece a una saga.
///
/// No es el proyecto en si: es la ficha que guarda la saga de esa novela. El
/// contenido, el manuscrito y el universo siguen viviendo en el archivo `.aer`
/// que la novela apunta con `path`.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct SagaNovel {
    pub id: String,
    pub title: String,
    /// Ruta del archivo `.aer` de la novela.
    pub path: String,
    pub author: Option<String>,
    pub genre: Option<String>,
    pub synopsis: Option<String>,
    /// Posicion de la novela dentro de la saga.
    pub sort_order: i64,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
}

/// Lo que comparten todas las novelas de una saga.
///
/// El universo, la linea temporal y los calendarios no son de una novela: son de
/// la saga entera. Este resumen es lo que la vista general de la saga enseña
/// para que se vea de un vistazo que mundo comparten las novelas.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct SagaSharedData {
    /// Numero de entradas del universo compartido.
    pub entries_count: i32,
    /// Numero de categorias del universo compartido.
    pub categories_count: i32,
    /// Numero de relaciones entre entidades del universo compartido.
    pub relations_count: i32,
    /// Numero de eventos de la linea temporal compartida.
    pub events_count: i32,
    /// Numero de calendarios compartidos.
    pub calendars_count: i32,
    /// Las categorias del universo compartido, con sus entradas.
    pub categories: Vec<SagaSharedCategory>,
    /// Los calendarios compartidos.
    pub calendars: Vec<CustomCalendar>,
    /// Los eventos de la linea temporal compartida.
    pub events: Vec<TimelineEvent>,
}

/// Una categoria del universo compartido, con las entradas que contiene.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct SagaSharedCategory {
    pub id: String,
    pub name: String,
    pub icon: Option<String>,
    pub color: Option<String>,
    /// Cuantas entradas tiene la categoria.
    pub entries_count: i32,
    /// Los nombres de las entradas de la categoria.
    pub entries: Vec<String>,
}
