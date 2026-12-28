//! Rutas de la aplicación, válidas en el escritorio y en Android.
//!
//! En el escritorio Aetheria guarda sus datos en la carpeta de configuración
//! del usuario: `%APPDATA%\aetheria` en Windows, `~/.config/aetheria` en Linux
//! y macOS. Esa carpeta se ha usado siempre, así que no se toca: quien ya
//! tiene novelas escritas las sigue encontrando donde estaban.
//!
//! En Android esa carpeta no existe. La aplicación vive dentro de un sandbox
//! y su directorio privado se resuelve con `app_data_dir`, que es la vía que
//! Tauri da para eso en móvil. Ahí viven los ajustes, la lista de proyectos
//! recientes, las copias de seguridad y las novelas que se crean dentro de la
//! propia aplicación.
//!
//! La carpeta se fija una vez, al arrancar, porque es el primer momento en el
//! que se tiene el `AppHandle` con el que Tauri resuelve las rutas del
//! sistema. A partir de ahí, el resto del programa solo pregunta por "la
//! carpeta de datos" y no tiene que enterarse de en qué plataforma está.

use std::fs;
use std::path::PathBuf;
use std::sync::OnceLock;

// `app.path()` solo se usa en Android: en el escritorio la carpeta sale de
// `dirs`.
#[cfg(target_os = "android")]
use tauri::Manager;

/// Carpeta de datos de la aplicación.
static CONFIG_DIR: OnceLock<PathBuf> = OnceLock::new();

/// Fija la carpeta de datos de la aplicación.
///
/// Solo la llama el arranque. Si ya estaba fijada se conserva la primera:
/// reiniciar la aplicación no debe cambiar de carpeta a mitad de una sesión.
pub fn set_config_dir(dir: PathBuf) {
    let _ = CONFIG_DIR.set(dir);
}

/// Resuelve la carpeta de datos y la deja fijada.
///
/// La llama el arranque de la aplicación. En el escritorio devuelve la misma
/// carpeta de siempre; en Android, el directorio privado del sandbox.
pub fn init(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    #[cfg(target_os = "android")]
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("No se pudo resolver la carpeta de datos: {}", e))?;

    #[cfg(not(target_os = "android"))]
    let dir = {
        let _ = app;
        dirs::config_dir()
            .ok_or("No se pudo encontrar el directorio de configuración")?
            .join("aetheria")
    };

    fs::create_dir_all(&dir).map_err(|e| format!("No se pudo crear la carpeta de datos: {}", e))?;

    set_config_dir(dir.clone());
    Ok(dir)
}

/// Carpeta de datos de la aplicación.
pub fn config_dir() -> Result<PathBuf, String> {
    if let Some(dir) = CONFIG_DIR.get() {
        return Ok(dir.clone());
    }

    // Sin inicializar solo se llega desde las pruebas, que corren en el
    // escritorio: ahí vale la carpeta de configuración de siempre.
    fallback_config_dir()
}

/// Carpeta de datos usada antes de que el arranque la fije.
#[cfg(not(target_os = "android"))]
fn fallback_config_dir() -> Result<PathBuf, String> {
    let dir = dirs::config_dir()
        .ok_or("No se pudo encontrar el directorio de configuración")?
        .join("aetheria");

    fs::create_dir_all(&dir)
        .map_err(|e| format!("No se pudo crear el directorio de configuración: {}", e))?;

    Ok(dir)
}

/// En Android la carpeta la fija siempre el arranque, así que si todavía no
/// está es que la aplicación no ha llegado a inicializarse.
#[cfg(target_os = "android")]
fn fallback_config_dir() -> Result<PathBuf, String> {
    Err("La carpeta de datos de la aplicación todavía no está lista".to_string())
}

/// Carpeta donde se guardan las novelas creadas dentro de la aplicación.
///
/// En el escritorio no se usa: ahí cada persona elige dónde guarda su
/// novela con el diálogo nativo de guardado. En Android no hay un sistema de
/// archivos abierto al que apuntar, así que las novelas que se crean dentro de
/// la aplicación viven aquí.
pub fn projects_dir() -> Result<PathBuf, String> {
    let dir = config_dir()?.join("projects");

    fs::create_dir_all(&dir)
        .map_err(|e| format!("No se pudo crear la carpeta de novelas: {}", e))?;

    Ok(dir)
}

/// Carpeta donde se guardan las sagas.
///
/// Igual que [`projects_dir`], en el escritorio no se usa: la saga vive en la
/// carpeta que la persona eligió. En Android, donde no se puede elegir
/// carpeta, vive aquí.
pub fn sagas_dir() -> Result<PathBuf, String> {
    let dir = config_dir()?.join("sagas");

    fs::create_dir_all(&dir).map_err(|e| format!("No se pudo crear la carpeta de sagas: {}", e))?;

    Ok(dir)
}

/// Convierte un titulo en un nombre de archivo seguro.
///
/// Se usa para dar nombre a las novelas que se crean dentro de la aplicación:
/// un titulo puede llevar acentos, barras o espacios, y un archivo no.
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
pub fn slug(nombre: &str) -> String {
    let limpio: String = nombre
        .chars()
        .map(|c| {
            if c.is_alphanumeric() {
                c.to_lowercase().next().unwrap_or(c)
            } else {
                '-'
            }
        })
        .collect();

    let limpio = limpio
        .split('-')
        .filter(|parte| !parte.is_empty())
        .collect::<Vec<_>>()
        .join("-");

    if limpio.is_empty() {
        "novela".to_string()
    } else {
        limpio
    }
}
