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

/// Carpeta de datos de la aplicacion.
///
/// En el escritorio es la carpeta de configuracion del usuario; en Android, el
/// directorio privado del sandbox. La resuelve el arranque: ver `paths::init`.
pub fn get_config_dir() -> Result<PathBuf, String> {
    crate::paths::config_dir()
}

/// Devuelve una ruta que todavia no exista, anadiendo un numero si hace falta.
///
/// Se usa para no pisar una novela que ya tiene el mismo nombre.
pub fn nombre_libre(dir: &Path, nombre: &str) -> PathBuf {
    let candidato = dir.join(nombre);
    if !candidato.exists() {
        return candidato;
    }

    let (base, extension) = match nombre.rsplit_once('.') {
        Some((base, extension)) => (base.to_string(), extension.to_string()),
        None => (nombre.to_string(), String::new()),
    };

    for numero in 2..1000 {
        let nuevo = if extension.is_empty() {
            format!("{}-{}", base, numero)
        } else {
            format!("{}-{}.{}", base, numero, extension)
        };
        let candidato = dir.join(nuevo);
        if !candidato.exists() {
            return candidato;
        }
    }

    dir.join(nombre)
}

/// Resuelve la ruta donde se guarda un proyecto nuevo.
///
/// En el escritorio es la ruta que la persona eligio en el dialogo nativo, tal
/// cual. En Android no puede ser: el dialogo devuelve un URI `content://` y
/// SQLite necesita un archivo de verdad, asi que la novela se crea dentro de la
/// carpeta de la aplicacion y el URI se ignora.
pub fn ruta_de_proyecto_nuevo(
    app: &tauri::AppHandle,
    ruta_elegida: &str,
    titulo: &str,
) -> Result<PathBuf, String> {
    #[cfg(target_os = "android")]
    {
        let _ = (app, ruta_elegida);
        let dir = crate::paths::projects_dir()?;
        Ok(nombre_libre(&dir, &format!("{}.aer", crate::paths::slug(titulo))))
    }

    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, titulo);
        Ok(PathBuf::from(ruta_elegida))
    }
}

/// Deja una novela lista para abrirse.
///
/// En el escritorio, una ruta ya es un archivo y no hay nada que hacer. En
/// Android el selector devuelve un URI `content://`, que no es una ruta: el
/// archivo se copia a la carpeta de la aplicacion y se abre la copia, porque
/// SQLite solo sabe abrir archivos de verdad.
pub fn preparar_proyecto_para_abrir(
    app: &tauri::AppHandle,
    ruta: &str,
) -> Result<PathBuf, String> {
    if !crate::filepick::es_uri(ruta) {
        return Ok(PathBuf::from(ruta));
    }

    // Un URI `file://` solo es una ruta con otra forma.
    if let Ok(path) = crate::filepick::como_file_path(ruta).into_path() {
        return Ok(path);
    }

    let dir = crate::paths::projects_dir()?;

    let nombre = crate::filepick::nombre_del_archivo(app, ruta)
        .filter(|n| !n.trim().is_empty())
        .unwrap_or_else(|| "novela.aer".to_string());
    let nombre = if nombre.to_lowercase().ends_with(".aer") {
        nombre
    } else {
        format!("{}.aer", nombre)
    };

    let destino = nombre_libre(&dir, &nombre);

    let datos = crate::filepick::leer_bytes(app, ruta)?;
    fs::write(&destino, datos).map_err(|e| format!("No se pudo copiar la novela: {}", e))?;

    Ok(destino)
}
