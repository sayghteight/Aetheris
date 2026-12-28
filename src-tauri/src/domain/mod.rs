//! Tipos de dominio de Aetheria.
//!
//! Aqui viven las formas de los datos: las que viajan serializadas al
//! frontend y las que comparten varios grupos de comandos. No hay logica ni
//! SQL aqui, solo la forma de los datos.
//!
//! Cada area tiene su propio fichero y todos los tipos se re-exportan desde
//! aqui, de modo que quien los use escriba `crate::domain::ProjectMetadata` en
//! lugar de recordar en que submodulo viven.

mod asset;
mod character;
mod corkboard;
mod dictionary;
mod lore;
mod manuscript;
mod metrics;
mod project;
mod saga;
mod scene;
mod search;
mod settings;
mod style;
mod timeline;
mod universe;
mod updater;

pub use asset::ProjectAsset;
pub use character::CharacterTrackingData;
pub use corkboard::{
    CorkboardCard, CorkboardData, CorkboardEntity, CorkboardEntityType, CorkboardTag,
};
pub use dictionary::PersonalDictionaryWord;
pub use lore::{EntityAppearance, LoreAppearances, SceneEntity};
pub use manuscript::{ChapterInfo, ManuscriptNode, NodeOrder, SceneInfo};
pub use metrics::{ChapterStat, DailyGoalProgress, DailyStat, SceneStat, WritingMetrics};
pub use project::{
    MigrationInfo, ProjectMetadata, ProjectProgress, ProjectSettings, RecentProject,
};
pub use saga::{Saga, SagaNovel, SagaSharedCategory, SagaSharedData};
pub use scene::{SceneRevision, SceneRevisionMeta};
pub use search::SearchResult;
pub use settings::{AppSettings, TabState, WorkspaceState};
pub use style::{analyze_scenes, SceneText, StyleReport};
pub use timeline::{CustomCalendar, TimelineEvent};
pub use universe::{
    UniverseCategory, WikiBlock, WikiCategory, WikiData, WikiEntry, WikiEntryType,
    WikiEntryWithBlocks, WikiRelation,
};
pub use updater::{AppUpdateInfo, UpdateChannel};
// El progreso de la actualizacion solo se usa en el escritorio.
#[cfg(not(target_os = "android"))]
pub use updater::UpdateProgress;
