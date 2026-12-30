//! Comandos de Tauri, agrupados por area funcional.
//!
//! Cada submodulo agrupa los comandos de un area (proyecto, manuscrito,
//! escenas, universo...) con sus ayudas, de modo que `lib.rs` pueda
//! registrarlos todos igual que antes: `commands::create_project`,
//! `commands::search_all`, etc.
//!
//! Los submodulos usan `use super::*;` para heredar de aqui los imports que
//! casi todos necesitan (el estado, la conexion, `Uuid`...). Los comandos que
//! usan un submodulo de la aplicacion que se llama igual que un submodulo
//! de aqui (hoy solo `backup`) lo importan de forma explicita.

mod common;

pub mod assets;
pub mod backup;
pub mod characters;
pub mod corkboard;
pub mod dictionary;
pub mod export;
pub mod lore;
pub mod manuscript;
pub mod metrics;
pub mod project;
pub mod revisions;
pub mod saga;
pub mod scene;
pub mod search;
pub mod settings;
pub mod speech;
pub mod style;
pub mod timeline;
pub mod universe;
pub mod updater;

// ── Imports comunes ──────────────────────────────────────────────────────────
// Se re-exportan para que los submodulos los hereden con `use super::*;`.
pub use crate::backup::{BackupStatus, ProjectContext, SnapshotInfo};
pub use crate::database::{initialize_database, initialize_database_with_universe};
pub use crate::domain::*;
pub use crate::state::AppState;
pub use rusqlite::{Connection, OpenFlags};
pub use serde_json;
pub use std::fs;
pub use std::path::{Path, PathBuf};
pub use std::sync::atomic::Ordering;
pub use tauri::State;
pub use uuid::Uuid;

// ── Re-exports de los comandos ───────────────────────────────────────────────
// `lib.rs` registra los comandos con `commands::nombre`, asi que todos tienen
// que quedar accesibles desde aqui.
pub use assets::*;
pub use backup::*;
pub use characters::*;
pub use common::*;
pub use corkboard::*;
pub use dictionary::*;
pub use export::*;
pub use lore::*;
pub use manuscript::*;
pub use metrics::*;
pub use project::*;
pub use revisions::*;
pub use saga::*;
pub use scene::*;
pub use search::*;
pub use settings::*;
pub use speech::*;
pub use style::*;
pub use timeline::*;
pub use universe::*;
pub use updater::*;

#[cfg(test)]
mod tests;
