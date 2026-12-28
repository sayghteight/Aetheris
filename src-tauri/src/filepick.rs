//! Archivos que elige la persona en un dialogo nativo.
//!
//! En el escritorio, el dialogo devuelve una ruta normal del sistema de
//! archivos. En Android devuelve un URI `content://`, que no es una ruta: es la
//! direccion de un proveedor de contenido del sistema, y el sistema de
//! archivos no sabe abrirlo con `std::fs`.
//!
//! El plugin `fs` de Tauri sabe convertir ese URI en un descriptor de archivo
//! en Android. Aqui se unifican las dos cosas: el resto del programa pide
//! "abre este archivo" y no tiene que saber en que plataforma esta.
//!
//! Ningun archivo de este modulo da acceso a archivos que la persona no haya
//! elegido: todos llegan desde un dialogo nativo, que es justo lo que el
//! usuario ha autorizado.

use std::io::{Read, Write};

use tauri::Manager;
use tauri_plugin_fs::{FilePath, FsExt, OpenOptions};

/// Dice si lo que devuelve el dialogo nativo es un URI y no una ruta.
///
/// En Android casi siempre lo es; en el escritorio, casi nunca.
pub fn es_uri(ruta: &str) -> bool {
    ruta.starts_with("content://") || ruta.starts_with("file://")
}

/// Convierte una ruta o un URI en el tipo que entiende el plugin `fs`.
pub fn como_file_path(ruta: &str) -> FilePath {
    // `FilePath` nunca falla al parsearse: si no es un URI, es una ruta.
    ruta.parse::<FilePath>()
        .expect("FilePath no puede fallar al parsearse")
}

/// Abre un archivo para lectura.
pub fn abrir_para_leer(
    app: &tauri::AppHandle,
    ruta: &FilePath,
) -> Result<std::fs::File, String> {
    let mut opciones = OpenOptions::new();
    opciones.read(true);

    app.fs()
        .open(ruta.clone(), opciones)
        .map_err(|e| format!("No se pudo abrir el archivo: {}", e))
}

/// Abre un archivo para escritura, vaciandolo si ya existia.
pub fn abrir_para_escribir(
    app: &tauri::AppHandle,
    ruta: &FilePath,
) -> Result<std::fs::File, String> {
    let mut opciones = OpenOptions::new();
    opciones.write(true).create(true).truncate(true);

    app.fs()
        .open(ruta.clone(), opciones)
        .map_err(|e| format!("No se pudo abrir el archivo para escribir: {}", e))
}

/// Lee un archivo entero.
pub fn leer_bytes(app: &tauri::AppHandle, ruta: &str) -> Result<Vec<u8>, String> {
    let mut archivo = abrir_para_leer(app, &como_file_path(ruta))?;
    let mut datos = Vec::new();

    archivo
        .read_to_end(&mut datos)
        .map_err(|e| format!("No se pudo leer el archivo: {}", e))?;

    Ok(datos)
}

/// Escribe un archivo entero.
pub fn escribir_bytes(
    app: &tauri::AppHandle,
    ruta: &FilePath,
    datos: &[u8],
) -> Result<(), String> {
    let mut archivo = abrir_para_escribir(app, ruta)?;

    archivo
        .write_all(datos)
        .map_err(|e| format!("No se pudo escribir el archivo: {}", e))?;

    archivo
        .flush()
        .map_err(|e| format!("No se pudo guardar el archivo: {}", e))
}

/// Nombre del archivo, venga de una ruta o de un URI de Android.
///
/// En Android el nombre de un `content://` no se puede deducir de la cadena:
/// lo resuelve el sistema, que es quien sabe como se llama el archivo de
/// verdad.
pub fn nombre_del_archivo(app: &tauri::AppHandle, ruta: &str) -> Option<String> {
    app.path().file_name(ruta)
}

/// Extension del archivo, en minusculas y sin el punto.
///
/// Los URI de Android no traen la extension en un sitio fijo, asi que se saca
/// del nombre que da el sistema.
pub fn extension_del_archivo(app: &tauri::AppHandle, ruta: &str) -> String {
    let nombre = nombre_del_archivo(app, ruta).unwrap_or_default();

    std::path::Path::new(&nombre)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase()
}
