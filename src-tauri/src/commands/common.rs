//! Ayudas compartidas por varios grupos de comandos.

use super::*;

/// Lee los metadatos del proyecto de una conexion abierta.
pub fn read_project_metadata(conn: &Connection) -> Result<ProjectMetadata, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, title, author, description, genre, synopsis, created_at, updated_at
             FROM project_metadata
             LIMIT 1;",
        )
        .map_err(|e| e.to_string())?;

    stmt.query_row([], |row| {
        Ok(ProjectMetadata {
            id: row.get(0)?,
            title: row.get(1)?,
            author: row.get(2)?,
            description: row.get(3)?,
            genre: row.get(4)?,
            synopsis: row.get(5)?,
            created_at: row.get(6)?,
            updated_at: row.get(7)?,
        })
    })
    .map_err(|e| format!("No se encontraron metadatos de proyecto válidos: {}", e))
}

// Extensión rápida para retornar un String customizado en lugar de Option para manejar errores
pub trait OptionExt<T> {
    fn ok_ok_or(self, err: &str) -> Result<T, String>;
}
impl<T> OptionExt<T> for Option<T> {
    fn ok_ok_or(self, err: &str) -> Result<T, String> {
        self.ok_or_else(|| err.to_string())
    }
}

pub fn get_config_dir() -> Result<PathBuf, String> {
    let config_dir = dirs::config_dir()
        .ok_or("No se pudo encontrar el directorio de configuración")?
        .join("aetheria");

    if !config_dir.exists() {
        fs::create_dir_all(&config_dir)
            .map_err(|e| format!("No se pudo crear el directorio de configuración: {}", e))?;
    }

    Ok(config_dir)
}
