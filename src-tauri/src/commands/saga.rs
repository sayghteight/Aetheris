//! Comandos de las sagas: el contenedor que agrupa varias novelas.
//!
//! Una saga es una carpeta con un manifiesto (`saga.json`) y una subcarpeta
//! `novels/` donde viven los archivos `.aer` de las novelas que la forman. Cada
//! novela sigue siendo un proyecto completo e independiente —con su manuscrito,
//! sus escenas y sus copias de seguridad—, de modo que la saga solo se ocupa de
//! agruparlas y de mantener su orden.
//!
//! La saga tiene ademas un archivo propio (`saga.aer`) con lo que **comparten**
//! todas sus novelas: el universo, la linea temporal, los calendarios y los
//! adjuntos. Asi una entidad, un evento o un calendario escritos en una novela
//! se ven en las demas, que es lo que hace que la saga sea un unico mundo y no
//! una simple lista de novelas.
//!
//! El manifiesto guarda la ruta de cada novela **relativa** a la carpeta de la
//! saga, para que la saga pueda moverse de sitio sin romperse.

use super::*;

use rusqlite::params_from_iter;
use rusqlite::types::Value as SqlValue;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

use crate::commands::project::{inicializar_novela, remove_recent_project};
use crate::state::SagaContext;

/// Extension de la carpeta que contiene una saga.
pub const SAGA_EXTENSION: &str = "aersaga";
/// Nombre del manifiesto que describe la saga.
pub const MANIFEST_FILE: &str = "saga.json";
/// Subcarpeta donde se guardan los archivos de las novelas.
pub const NOVELS_DIR: &str = "novels";
/// Nombre del archivo con los datos compartidos de la saga.
pub const SHARED_DB_FILE: &str = "saga.aer";

/// El manifiesto de la saga tal y como vive en el disco.
///
/// A diferencia de [`Saga`], aqui la ruta de cada novela es relativa a la
/// carpeta de la saga: asi la saga puede moverse de sitio sin romperse.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
struct SagaManifest {
    id: String,
    title: String,
    author: Option<String>,
    description: Option<String>,
    genre: Option<String>,
    synopsis: Option<String>,
    created_at: Option<String>,
    updated_at: Option<String>,
    novels: Vec<SagaManifestNovel>,
}

/// Una novela tal y como vive en el manifiesto de la saga.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
struct SagaManifestNovel {
    id: String,
    title: String,
    /// Ruta del archivo `.aer` relativa a la carpeta de la saga.
    file: String,
    author: Option<String>,
    genre: Option<String>,
    synopsis: Option<String>,
    sort_order: i64,
    created_at: Option<String>,
    updated_at: Option<String>,
}

// ── Utilidades de ruta ─────────────────────────────────────────────────────────

/// Ruta del manifiesto de la saga de una carpeta.
fn manifest_path(saga_dir: &Path) -> PathBuf {
    saga_dir.join(MANIFEST_FILE)
}

/// Ruta de la carpeta donde viven las novelas de la saga.
fn novels_dir(saga_dir: &Path) -> PathBuf {
    saga_dir.join(NOVELS_DIR)
}

/// Convierte un titulo en un nombre de archivo valido.
///
/// Se quedan las letras y los numeros (tambien los acentuados, que Windows
/// admite) y el resto se cambia por un guion. Los nombres reservados de
/// Windows se anteponen con `saga-` para que la carpeta se pueda crear.
fn nombre_de_archivo(titulo: &str) -> String {
    let limpio: String = titulo
        .trim()
        .to_lowercase()
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { '-' })
        .collect();

    let limpio = limpio
        .split('-')
        .filter(|parte| !parte.is_empty())
        .collect::<Vec<&str>>()
        .join("-");

    let limpio = if limpio.is_empty() {
        "saga".to_string()
    } else {
        limpio
    };

    let reservadas = [
        "con", "prn", "aux", "nul", "com1", "com2", "com3", "com4", "com5", "com6", "com7",
        "com8", "com9", "lpt1", "lpt2", "lpt3", "lpt4", "lpt5", "lpt6", "lpt7", "lpt8", "lpt9",
    ];

    if reservadas.contains(&limpio.as_str()) {
        format!("saga-{}", limpio)
    } else {
        limpio
    }
}

/// Dice si una ruta es la carpeta de una saga.
fn es_carpeta_de_saga(ruta: &Path) -> bool {
    ruta.extension().map_or(false, |ext| ext == SAGA_EXTENSION)
}

/// Normaliza una ruta para compararla sin depender de como se escriban los
/// separadores ni de las mayusculas.
fn normalizar(ruta: &Path) -> String {
    ruta.to_string_lossy().replace('\\', "/").to_lowercase()
}

// ── La base de datos compartida ───────────────────────────────────────────────

/// Ruta del archivo con los datos compartidos de la saga.
///
/// Es una base de datos como cualquier otra, pero guarda lo que las novelas
/// comparten: el universo, la linea temporal, los calendarios y los adjuntos.
/// Cada novela conserva en su archivo lo que es suyo: el manuscrito, las
/// escenas, las revisiones y sus apariciones.
fn ruta_de_base_compartida(saga_dir: &Path) -> PathBuf {
    saga_dir.join(SHARED_DB_FILE)
}

/// Abre la base de datos compartida de la saga, creandola si no existe.
///
/// El archivo se deja siempre al dia: una saga creada con una version anterior
/// tiene aqui su migracion pendiente, igual que una novela.
pub fn abrir_base_compartida(saga_dir: &Path) -> Result<Connection, String> {
    let conn = Connection::open(ruta_de_base_compartida(saga_dir))
        .map_err(|e| format!("No se pudo abrir la base de datos de la saga: {}", e))?;

    crate::database::initialize_database_with_universe(&conn, &conn)
        .map_err(|e| format!("Error actualizando la base de datos de la saga: {}", e))?;

    Ok(conn)
}

/// La carpeta de la saga a la que pertenece una novela, si la hay.
///
/// Una novela de saga vive en `<saga>/novels/<novela>.aer`: se sube desde su
/// carpeta hasta encontrar la carpeta `.aersaga` que la contiene y que tiene su
/// manifiesto.
///
/// El manifiesto es la verdad: una novela que sigue dentro de la carpeta pero que
/// ya no esta en la lista es una novela independiente. Una novela de la
/// biblioteca no tiene ninguna.
pub fn carpeta_de_saga_de_novela(novela_path: &Path) -> Option<PathBuf> {
    let carpeta = novela_path.parent()?;

    for ancestro in carpeta.ancestors() {
        if !es_carpeta_de_saga(ancestro) || !manifest_path(ancestro).exists() {
            continue;
        }

        let Ok(manifiesto) = leer_manifiesto(ancestro) else {
            continue;
        };

        let dentro = manifiesto.novels.iter().any(|n| {
            normalizar(&ancestro.join(&n.file)) == normalizar(novela_path)
        });

        if dentro {
            return Some(ancestro.to_path_buf());
        }
    }

    None
}

/// Prepara el contexto de la saga a la que pertenece una novela.
///
/// Devuelve `None` si la novela es independiente: en ese caso su universo esta
/// en su propio archivo y no hay nada compartido que abrir.
pub fn contexto_de_saga(novela_path: &Path) -> Result<Option<SagaContext>, String> {
    let Some(saga_dir) = carpeta_de_saga_de_novela(novela_path) else {
        return Ok(None);
    };

    let manifiesto = leer_manifiesto(&saga_dir)?;
    let conn = abrir_base_compartida(&saga_dir)?;

    // El archivo compartido tiene su propia carpeta de copias de seguridad: es
    // el mundo de la saga y no puede depender de la copia de una novela.
    let backup = ProjectContext::new(
        manifiesto.id.clone(),
        manifiesto.title.clone(),
        ruta_de_base_compartida(&saga_dir),
    );

    Ok(Some(SagaContext {
        saga_path: saga_dir,
        conn,
        backup,
    }))
}

// ── Lectura y escritura del manifiesto ────────────────────────────────────────

/// Lee el manifiesto de la saga de una carpeta.
fn leer_manifiesto(saga_dir: &Path) -> Result<SagaManifest, String> {
    let ruta = manifest_path(saga_dir);
    if !ruta.exists() {
        return Err("Esta carpeta no es una saga de Aetheria".to_string());
    }

    let contenido = fs::read_to_string(&ruta)
        .map_err(|e| format!("No se pudo leer el manifiesto de la saga: {}", e))?;

    serde_json::from_str(&contenido)
        .map_err(|e| format!("El manifiesto de la saga esta danado: {}", e))
}

/// Guarda el manifiesto de la saga en su carpeta.
fn escribir_manifiesto(saga_dir: &Path, manifiesto: &SagaManifest) -> Result<(), String> {
    let contenido = serde_json::to_string_pretty(manifiesto)
        .map_err(|e| format!("Error guardando el manifiesto de la saga: {}", e))?;

    fs::write(manifest_path(saga_dir), contenido)
        .map_err(|e| format!("No se pudo guardar el manifiesto de la saga: {}", e))
}

/// Convierte el manifiesto de disco en la saga que ve el frontend.
///
/// Las rutas de las novelas pasan a ser absolutas: el frontend trabaja con
/// ellas para abrir los archivos `.aer`.
fn saga_desde_manifiesto(saga_dir: &Path, manifiesto: &SagaManifest) -> Saga {
    let novelas = manifiesto
        .novels
        .iter()
        .map(|novela| SagaNovel {
            id: novela.id.clone(),
            title: novela.title.clone(),
            path: saga_dir.join(&novela.file).to_string_lossy().to_string(),
            author: novela.author.clone(),
            genre: novela.genre.clone(),
            synopsis: novela.synopsis.clone(),
            sort_order: novela.sort_order,
            created_at: novela.created_at.clone(),
            updated_at: novela.updated_at.clone(),
        })
        .collect();

    Saga {
        id: manifiesto.id.clone(),
        title: manifiesto.title.clone(),
        author: manifiesto.author.clone(),
        description: manifiesto.description.clone(),
        genre: manifiesto.genre.clone(),
        synopsis: manifiesto.synopsis.clone(),
        path: saga_dir.to_string_lossy().to_string(),
        created_at: manifiesto.created_at.clone(),
        updated_at: manifiesto.updated_at.clone(),
        novels: novelas,
    }
}

/// Lee una saga de su carpeta y la devuelve con sus novelas.
fn leer_saga(saga_dir: &Path) -> Result<Saga, String> {
    let manifiesto = leer_manifiesto(saga_dir)?;
    Ok(saga_desde_manifiesto(saga_dir, &manifiesto))
}

// ── Copias de seguridad ────────────────────────────────────────────────────────

/// Elimina las copias de seguridad de una novela.
///
/// Las copias viven en la carpeta global de backups, con el identificador del
/// proyecto como nombre, asi que hay que leer ese identificador del archivo
/// `.aer` antes de borrarlo.
fn borrar_backups_de_novela(novela_path: &Path) {
    let Some(id) = leer_id_de_novela(novela_path) else {
        return;
    };

    let Ok(backups_root) = crate::backup::backups_root() else {
        return;
    };

    let ctx = ProjectContext::with_root(
        id,
        "Novela de la saga".to_string(),
        novela_path.to_path_buf(),
        backups_root,
    );

    let carpeta = crate::backup::project_backup_path(&ctx);
    if carpeta.exists() {
        let _ = fs::remove_dir_all(&carpeta);
    }
}

/// Lee el identificador de una novela sin modificarla.
fn leer_id_de_novela(novela_path: &Path) -> Option<String> {
    let conn = Connection::open_with_flags(novela_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .or_else(|_| Connection::open(novela_path))
        .ok()?;

    conn.query_row("SELECT id FROM project_metadata LIMIT 1;", [], |row| {
        row.get::<_, String>(0)
    })
    .ok()
}

// ── El universo que viaja entre bases de datos ───────────────────────────────

/// Las tablas que una saga comparte entre sus novelas.
///
/// El orden importa: las categorias van antes que las entradas, y los
/// calendarios antes que los eventos, porque hay claves foraneas que lo
/// exigen.
const TABLAS_COMPARTIDAS: &[(&str, &[&str])] = &[
    (
        "universe_entry_types",
        &["id", "name_es", "name_en", "icon", "color", "detect_mentions"],
    ),
    (
        "universe_categories",
        &[
            "id",
            "name",
            "description",
            "icon",
            "color",
            "sort_order",
            "created_at",
            "updated_at",
        ],
    ),
    (
        "universe_entries",
        &[
            "id",
            "category_id",
            "entry_type",
            "name",
            "brief_description",
            "icon",
            "cover_image_id",
            "is_featured",
            "tags",
            "metadata",
            "aliases",
            "created_at",
            "updated_at",
        ],
    ),
    (
        "universe_blocks",
        &[
            "id",
            "entry_id",
            "block_order",
            "block_type",
            "content",
            "width",
            "title",
            "created_at",
            "updated_at",
        ],
    ),
    (
        "universe_relations",
        &[
            "id",
            "source_entry_id",
            "target_entry_id",
            "relation_type",
            "description",
            "created_at",
        ],
    ),
    ("project_assets", &["id", "filename", "mime_type", "data", "created_at"]),
    (
        "custom_calendars",
        &["id", "name", "months_json", "days_per_week", "era_name"],
    ),
    (
        "timeline_events",
        &[
            "id",
            "scene_id",
            "calendar_id",
            "year",
            "month",
            "day",
            "hour",
            "minute",
            "title",
            "description",
        ],
    ),
];

/// El valor de una celda, como tipo de Rust.
fn valor_de_celda(row: &rusqlite::Row<'_>, indice: usize) -> SqlValue {
    use rusqlite::types::ValueRef;

    match row.get_ref(indice) {
        Ok(ValueRef::Null) => SqlValue::Null,
        Ok(ValueRef::Integer(numero)) => SqlValue::Integer(numero),
        Ok(ValueRef::Real(numero)) => SqlValue::Real(numero),
        Ok(ValueRef::Text(texto)) => SqlValue::Text(String::from_utf8_lossy(texto).into_owned()),
        Ok(ValueRef::Blob(bits)) => SqlValue::Blob(bits.to_vec()),
        Err(_) => SqlValue::Null,
    }
}

/// Los nombres de las columnas de una tabla.
///
/// Se pregunta a SQLite con `PRAGMA table_info`: la segunda columna de cada
/// fila es el nombre de la columna.
fn columnas_de_la_tabla(conn: &Connection, tabla: &str) -> HashSet<String> {
    let Ok(mut stmt) = conn.prepare(&format!("PRAGMA table_info('{}');", tabla)) else {
        return HashSet::new();
    };

    stmt.query_map([], |row| row.get::<_, String>(1))
        .map(|filas| filas.filter_map(|r| r.ok()).collect())
        .unwrap_or_default()
}

/// Las columnas de una tabla que existen en las dos bases de datos.
///
/// La saga y sus novelas no siempre tienen la misma version del esquema: una
/// novela puede ser de antes de que los bloques tuvieran titulo, por ejemplo.
/// Copiar solo las columnas que existen en las dos evita que la copia falle y
/// que se pierdan los datos que si se pueden copiar.
fn columnas_comunes(
    origen: &Connection,
    destino: &Connection,
    tabla: &str,
    columnas: &[&str],
) -> Vec<String> {
    let del_origen = columnas_de_la_tabla(origen, tabla);
    let del_destino = columnas_de_la_tabla(destino, tabla);

    columnas
        .iter()
        .filter(|columna| del_origen.contains(**columna) && del_destino.contains(**columna))
        .map(|columna| columna.to_string())
        .collect()
}

/// Copia las filas de una tabla de una base de datos a otra.
///
/// Las filas que ya estan en el destino se respetan: la saga manda, y lo que
/// llega de una novela solo se anade.
fn copiar_tabla(
    origen: &Connection,
    destino: &Connection,
    tabla: &str,
    columnas: &[&str],
) -> Result<(), String> {
    let columnas = columnas_comunes(origen, destino, tabla, columnas);
    if columnas.is_empty() {
        return Ok(());
    }

    let marcadores = (1..=columnas.len())
        .map(|indice| format!("?{}", indice))
        .collect::<Vec<_>>()
        .join(", ");

    let consulta = format!(
        "INSERT OR IGNORE INTO {} ({}) VALUES ({});",
        tabla,
        columnas.join(", "),
        marcadores
    );

    let filas = {
        let mut stmt = origen
            .prepare(&format!("SELECT {} FROM {};", columnas.join(", "), tabla))
            .map_err(|e| format!("Error leyendo {}: {}", tabla, e))?;

        let filas = stmt
            .query_map([], |row| {
                let mut valores = Vec::with_capacity(columnas.len());
                for indice in 0..columnas.len() {
                    valores.push(valor_de_celda(row, indice));
                }
                Ok(valores)
            })
            .map_err(|e| format!("Error leyendo {}: {}", tabla, e))?;

        filas
            .filter_map(|fila| fila.ok())
            .collect::<Vec<Vec<SqlValue>>>()
    };

    for valores in filas {
        destino
            .execute(&consulta, params_from_iter(valores))
            .map_err(|e| format!("Error copiando {}: {}", tabla, e))?;
    }

    Ok(())
}

/// Copia los datos compartidos de una base de datos a otra.
///
/// Se copian las categorias, las entradas, sus bloques, las relaciones, los
/// adjuntos, los calendarios y los eventos: todo lo que las novelas de una
/// saga comparten.
fn copiar_universo(origen: &Connection, destino: &Connection) -> Result<(), String> {
    for (tabla, columnas) in TABLAS_COMPARTIDAS {
        copiar_tabla(origen, destino, tabla, columnas)?;
    }

    unir_universo_antiguo(origen, destino)
}

/// Vacia los datos compartidos de una base de datos.
///
/// Se usa cuando el universo de una novela pasa a ser de la saga: la novela se
/// queda con su manuscrito y sus escenas, pero sus entradas, su linea temporal
/// y sus calendarios pasan a vivir en el archivo de la saga.
fn vaciar_universo(conn: &Connection) -> Result<(), String> {
    for tabla in [
        "universe_blocks",
        "universe_relations",
        "universe_entries",
        "universe_categories",
        "timeline_events",
        "custom_calendars",
        "project_assets",
        "universe_state",
    ] {
        conn.execute(&format!("DELETE FROM {};", tabla), [])
            .map_err(|e| format!("Error vaciando {}: {}", tabla, e))?;
    }

    Ok(())
}

/// El universo antiguo guardado en una base de datos.
///
/// Es un JSON con las categorias y sus entradas, y lo usa el editor para
/// ofrecer nombres al escribir. Si no hay o esta danado se devuelve una lista
/// vacia: el universo de verdad vive en las tablas nuevas.
fn leer_universo_antiguo(conn: &Connection) -> Vec<serde_json::Value> {
    let payload: String = conn
        .query_row(
            "SELECT data FROM universe_state WHERE id = 'default' LIMIT 1;",
            [],
            |row| row.get(0),
        )
        .unwrap_or_default();

    let valor: serde_json::Value = match serde_json::from_str(&payload) {
        Ok(valor) => valor,
        Err(_) => return Vec::new(),
    };

    if let Some(lista) = valor.as_array() {
        return lista.clone();
    }

    valor
        .get("categories")
        .and_then(|v| v.as_array())
        .or_else(|| valor.get("entries").and_then(|v| v.as_array()))
        .cloned()
        .unwrap_or_default()
}

/// Une el universo antiguo de dos bases de datos.
///
/// Cuando una novela entra en una saga, sus entradas se anaden a las que ya
/// tenia la saga sin repetir ninguna.
fn unir_universo_antiguo(origen: &Connection, destino: &Connection) -> Result<(), String> {
    let del_origen = leer_universo_antiguo(origen);
    if del_origen.is_empty() {
        return Ok(());
    }

    let mut del_destino = leer_universo_antiguo(destino);

    for categoria in del_origen {
        let id = categoria
            .get("id")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string();

        let entradas = categoria
            .get("entries")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();

        let Some(existente) = del_destino.iter_mut().find(|c| {
            c.get("id")
                .and_then(|v| v.as_str())
                .map(|id| id.to_string())
                == Some(id.clone())
        }) else {
            del_destino.push(categoria);
            continue;
        };

        let mut sus_entradas = existente
            .get("entries")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();

        for entrada in entradas {
            let entrada_id = entrada
                .get("id")
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .to_string();
            let ya_esta = sus_entradas.iter().any(|e| {
                e.get("id")
                    .and_then(|v| v.as_str())
                    .map(|id| id.to_string())
                    == Some(entrada_id.clone())
            });
            if !ya_esta {
                sus_entradas.push(entrada);
            }
        }

        if let Some(mapa) = existente.as_object_mut() {
            mapa.insert("entries".to_string(), serde_json::Value::Array(sus_entradas));
        }
    }

    let payload = serde_json::to_string(&del_destino)
        .map_err(|e| format!("Error guardando el universo de la saga: {}", e))?;

    destino.execute(
        "INSERT INTO universe_state (id, data, updated_at) VALUES ('default', ?1, CURRENT_TIMESTAMP)
         ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at;",
        [&payload],
    )
    .map_err(|e| format!("Error guardando el universo de la saga: {}", e))?;

    Ok(())
}

/// Pasa el universo de una novela al de la saga.
///
/// La novela se queda con su manuscrito, sus escenas y sus apariciones, pero
/// sus entradas, su linea temporal y sus calendarios pasan al archivo
/// compartido de la saga. Las apariciones siguen valiendo porque guardan el
/// identificador de la entidad, que no cambia al moverla.
fn pasar_universo_a_la_saga(novela_path: &Path, saga_dir: &Path) -> Result<(), String> {
    let conn = Connection::open(novela_path)
        .map_err(|e| format!("No se pudo abrir la novela: {}", e))?;

    // La novela se pone al dia antes de mover nada: sus claves foraneas
    // cruzadas se sueltan y sus apariciones se recalculan.
    crate::database::initialize_database_with_universe(&conn, &conn)
        .map_err(|e| format!("Error actualizando la estructura de la novela: {}", e))?;

    let saga = abrir_base_compartida(saga_dir)?;

    copiar_universo(&conn, &saga)?;
    vaciar_universo(&conn)?;

    Ok(())
}

/// Devuelve el universo de la saga a una novela.
///
/// Se usa cuando una novela sale de la saga pero su archivo se conserva: la
/// novela se queda con una copia de lo que compartian, para que no se quede
/// sin personajes ni sin calendario.
fn devolver_universo_a_la_novela(novela_path: &Path, saga_dir: &Path) -> Result<(), String> {
    if !novela_path.exists() {
        return Ok(());
    }

    let saga = abrir_base_compartida(saga_dir)?;
    let conn = Connection::open(novela_path)
        .map_err(|e| format!("No se pudo abrir la novela: {}", e))?;

    // La novela se pone al dia antes de recibir nada: asi el universo de la
    // saga cabe entero, con las columnas que tenga.
    crate::database::initialize_database_with_universe(&conn, &conn)
        .map_err(|e| format!("Error actualizando la estructura de la novela: {}", e))?;

    // Lo que quedara de su propio universo se borra antes de copiar: a partir
    // de ahora el universo es el de la saga, y el de la saga manda. Sin esto,
    // las categorias por defecto que se siembran al abrir la novela se
    // quedarian por delante de las de la saga, con sus nombres viejos.
    vaciar_universo(&conn)?;

    copiar_universo(&saga, &conn)?;

    Ok(())
}

// ── Comandos ───────────────────────────────────────────────────────────────────

/// Crea una saga nueva dentro de la carpeta indicada.
///
/// La carpeta de la saga se crea con el nombre del titulo, terminado en
/// `.aersaga`, y dentro se prepara la carpeta `novels/` donde iran las novelas
/// que se creen despues.
///
/// Si la carpeta padre viene vacia, la saga se crea dentro de la carpeta de la
/// aplicacion. Es lo que pasa en Android, donde el selector de carpetas no
/// existe: la saga vive en el directorio privado de la aplicacion.
#[tauri::command]
pub fn create_saga(
    parent_path: String,
    title: String,
    author: Option<String>,
    genre: Option<String>,
    synopsis: Option<String>,
) -> Result<Saga, String> {
    let padre = if parent_path.trim().is_empty() {
        crate::paths::sagas_dir()?
    } else {
        let elegido = Path::new(&parent_path);
        if !elegido.exists() {
            return Err("La carpeta elegida no existe".to_string());
        }
        if !elegido.is_dir() {
            return Err("La ruta elegida no es una carpeta".to_string());
        }
        elegido.to_path_buf()
    };

    if title.trim().is_empty() {
        return Err("La saga necesita un titulo".to_string());
    }

    let saga_dir = padre.join(format!("{}.{}", nombre_de_archivo(&title), SAGA_EXTENSION));
    if saga_dir.exists() {
        return Err("Ya hay una saga con ese nombre en esa carpeta".to_string());
    }

    fs::create_dir_all(novels_dir(&saga_dir))
        .map_err(|e| format!("No se pudo crear la carpeta de la saga: {}", e))?;

    // La saga tiene su propia base de datos: ahi viven el universo, la linea
    // temporal y los calendarios que comparten todas sus novelas.
    let conn = abrir_base_compartida(&saga_dir)?;
    drop(conn);

    let ahora = chrono::Utc::now().to_rfc3339();
    let manifiesto = SagaManifest {
        id: Uuid::new_v4().to_string(),
        title: title.trim().to_string(),
        author,
        description: Some(String::new()),
        genre,
        synopsis,
        created_at: Some(ahora.clone()),
        updated_at: Some(ahora),
        novels: Vec::new(),
    };

    escribir_manifiesto(&saga_dir, &manifiesto)?;

    Ok(saga_desde_manifiesto(&saga_dir, &manifiesto))
}

/// Abre una saga y devuelve sus novelas.
#[tauri::command]
pub fn open_saga(path: String) -> Result<Saga, String> {
    let saga_dir = Path::new(&path);
    if !saga_dir.exists() {
        return Err("La carpeta de la saga no existe".to_string());
    }
    if !es_carpeta_de_saga(saga_dir) {
        return Err("Elige una carpeta de saga terminada en .aersaga".to_string());
    }

    leer_saga(saga_dir)
}

/// Novelas y sagas que ya estan en la carpeta de la aplicacion.
///
/// En el escritorio esto no se usa: cada novela esta en la carpeta que eligio
/// la persona, y la biblioteca se arma con los proyectos recientes. En Android
/// no se puede elegir carpeta, asi que la biblioteca es exactamente lo que hay
/// en la carpeta de la aplicacion.
#[tauri::command]
pub fn get_local_library() -> Result<Vec<RecentProject>, String> {
    let mut entradas: Vec<RecentProject> = Vec::new();

    // Las novelas sueltas: los archivos `.aer` de la carpeta de novelas.
    if let Ok(dir) = crate::paths::projects_dir() {
        if let Ok(lectura) = fs::read_dir(&dir) {
            for entrada in lectura.flatten() {
                let ruta = entrada.path();
                if ruta.extension().map_or(true, |ext| ext != "aer") {
                    continue;
                }

                let (titulo, autor, genero, _) = leer_datos_de_novela(&ruta);

                entradas.push(RecentProject {
                    path: ruta.to_string_lossy().to_string(),
                    title: titulo,
                    author: autor,
                    genre: genero,
                    last_opened: fecha_de_modificacion(&ruta),
                    kind: "novel".to_string(),
                });
            }
        }
    }

    // Las sagas: cada carpeta `.aersaga` de la carpeta de sagas.
    if let Ok(dir) = crate::paths::sagas_dir() {
        if let Ok(lectura) = fs::read_dir(&dir) {
            for entrada in lectura.flatten() {
                let ruta = entrada.path();
                if !es_carpeta_de_saga(&ruta) {
                    continue;
                }

                let Ok(manifiesto) = leer_manifiesto(&ruta) else {
                    continue;
                };

                entradas.push(RecentProject {
                    path: ruta.to_string_lossy().to_string(),
                    title: manifiesto.title,
                    author: manifiesto.author,
                    genre: manifiesto.genre,
                    last_opened: manifiesto.updated_at.clone().unwrap_or_default(),
                    kind: "saga".to_string(),
                });
            }
        }
    }

    Ok(entradas)
}

/// Fecha de la ultima modificacion de un archivo, en ISO 8601.
///
/// Se usa para ordenar la biblioteca: la novela tocada mas recientemente es la
/// que esta arriba.
fn fecha_de_modificacion(ruta: &Path) -> String {
    fs::metadata(ruta)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .and_then(|d| chrono::DateTime::from_timestamp(d.as_secs() as i64, 0))
        .map(|dt| dt.to_rfc3339())
        .unwrap_or_default()
}

/// La saga a la que pertenece la novela abierta, si la hay.
///
/// Se usa al abrir una novela de una saga desde fuera de su vista general: el
/// backend sabe de que saga se trata, asi que el frontend puede enseñar su
/// nombre y permitir volver a ella.
#[tauri::command]
pub fn get_open_saga(state: State<'_, AppState>) -> Result<Option<Saga>, String> {
    let guard = state.saga.lock().map_err(|_| "Error bloqueando estado")?;
    let Some(contexto) = guard.as_ref() else {
        return Ok(None);
    };

    Ok(Some(leer_saga(&contexto.saga_path)?))
}

/// Los datos que comparten todas las novelas de la saga.
///
/// La vista general de la saga la usa para ensenar el universo, la linea
/// temporal y los calendarios comunes sin tener que abrir una novela.
#[tauri::command]
pub fn get_saga_shared_data(path: String) -> Result<SagaSharedData, String> {
    let saga_dir = Path::new(&path);
    if !es_carpeta_de_saga(saga_dir) {
        return Err("Elige una carpeta de saga terminada en .aersaga".to_string());
    }
    if !manifest_path(saga_dir).exists() {
        return Err("Esta carpeta no es una saga de Aetheria".to_string());
    }

    // Solo lectura: mirar una saga no puede cambiarla.
    let ruta = ruta_de_base_compartida(saga_dir);
    let conn = Connection::open_with_flags(&ruta, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .or_else(|_| Connection::open(&ruta))
        .map_err(|e| format!("No se pudo abrir la base de datos de la saga: {}", e))?;

    leer_datos_compartidos(&conn)
}

/// Lee los datos compartidos de una base de datos.
fn leer_datos_compartidos(conn: &Connection) -> Result<SagaSharedData, String> {
    let entradas: i32 = conn
        .query_row("SELECT COUNT(*) FROM universe_entries;", [], |row| row.get(0))
        .unwrap_or(0);
    let categorias: i32 = conn
        .query_row("SELECT COUNT(*) FROM universe_categories;", [], |row| row.get(0))
        .unwrap_or(0);
    let relaciones: i32 = conn
        .query_row("SELECT COUNT(*) FROM universe_relations;", [], |row| row.get(0))
        .unwrap_or(0);
    let eventos: i32 = conn
        .query_row("SELECT COUNT(*) FROM timeline_events;", [], |row| row.get(0))
        .unwrap_or(0);
    let calendarios: i32 = conn
        .query_row("SELECT COUNT(*) FROM custom_calendars;", [], |row| row.get(0))
        .unwrap_or(0);

    let mut datos = SagaSharedData {
        entries_count: entradas,
        categories_count: categorias,
        relations_count: relaciones,
        events_count: eventos,
        calendars_count: calendarios,
        categories: Vec::new(),
        calendars: Vec::new(),
        events: Vec::new(),
    };

    // Las categorias con las entradas que contienen.
    let categorias_lista = {
        let mut stmt = conn
            .prepare("SELECT id, name, icon, color FROM universe_categories ORDER BY sort_order ASC, name ASC;")
            .map_err(|e| e.to_string())?;
        let filas = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, Option<String>>(2)?,
                    row.get::<_, Option<String>>(3)?,
                ))
            })
            .map_err(|e| e.to_string())?;
        let categorias: Vec<(String, String, Option<String>, Option<String>)> =
            filas.filter_map(|r| r.ok()).collect();
        categorias
    };

    for (id, name, icon, color) in categorias_lista {
        let entradas = {
            let mut stmt = conn
                .prepare("SELECT name FROM universe_entries WHERE category_id = ?1 ORDER BY name ASC;")
                .map_err(|e| e.to_string())?;
            let filas = stmt
                .query_map([&id], |row| row.get::<_, String>(0))
                .map_err(|e| e.to_string())?;
            let nombres: Vec<String> = filas.filter_map(|r| r.ok()).collect();
            nombres
        };

        let total = entradas.len() as i32;
        datos.categories.push(SagaSharedCategory {
            id,
            name,
            icon,
            color,
            entries_count: total,
            entries: entradas,
        });
    }

    // Los calendarios de la saga.
    let calendarios_lista = {
        let mut stmt = conn
            .prepare("SELECT id, name, months_json, days_per_week, era_name FROM custom_calendars ORDER BY name ASC;")
            .map_err(|e| e.to_string())?;
        let filas = stmt
            .query_map([], |row| {
                Ok(CustomCalendar {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    months_json: row.get(2)?,
                    days_per_week: row.get(3)?,
                    era_name: row.get(4)?,
                })
            })
            .map_err(|e| e.to_string())?;
        let calendarios: Vec<CustomCalendar> = filas.filter_map(|r| r.ok()).collect();
        calendarios
    };
    datos.calendars = calendarios_lista;

    // Los eventos de la linea temporal compartida.
    let eventos_lista = {
        let mut stmt = conn
            .prepare("SELECT id, scene_id, calendar_id, year, month, day, hour, minute, title, description FROM timeline_events ORDER BY year ASC, month ASC, day ASC, hour ASC, minute ASC;")
            .map_err(|e| e.to_string())?;
        let filas = stmt
            .query_map([], |row| {
                Ok(TimelineEvent {
                    id: row.get(0)?,
                    scene_id: row.get(1)?,
                    calendar_id: row.get(2)?,
                    year: row.get(3)?,
                    month: row.get(4)?,
                    day: row.get(5)?,
                    hour: row.get(6)?,
                    minute: row.get(7)?,
                    title: row.get(8)?,
                    description: row.get(9)?,
                })
            })
            .map_err(|e| e.to_string())?;
        let eventos: Vec<TimelineEvent> = filas.filter_map(|r| r.ok()).collect();
        eventos
    };
    datos.events = eventos_lista;

    Ok(datos)
}

/// Cambia los datos de la saga: titulo, autor, descripcion, genero y sinopsis.
///
/// Las novelas que la forman no se tocan.
#[tauri::command]
pub fn update_saga(
    path: String,
    title: String,
    author: Option<String>,
    description: Option<String>,
    genre: Option<String>,
    synopsis: Option<String>,
) -> Result<Saga, String> {
    let saga_dir = Path::new(&path);
    let mut manifiesto = leer_manifiesto(saga_dir)?;

    if title.trim().is_empty() {
        return Err("La saga necesita un titulo".to_string());
    }

    manifiesto.title = title.trim().to_string();
    manifiesto.author = author;
    manifiesto.description = description;
    manifiesto.genre = genre;
    manifiesto.synopsis = synopsis;
    manifiesto.updated_at = Some(chrono::Utc::now().to_rfc3339());

    escribir_manifiesto(saga_dir, &manifiesto)?;

    Ok(saga_desde_manifiesto(saga_dir, &manifiesto))
}

/// Crea una novela dentro de la saga.
///
/// La novela es un proyecto `.aer` completo, con su manuscrito y su universo,
/// que vive en la carpeta `novels/` de la saga. A partir de ahi se abre y se
/// trabaja igual que una novela de la biblioteca.
#[tauri::command]
pub fn create_saga_novel(
    saga_path: String,
    title: String,
    author: Option<String>,
    genre: Option<String>,
    synopsis: Option<String>,
) -> Result<Saga, String> {
    let saga_dir = Path::new(&saga_path);
    let mut manifiesto = leer_manifiesto(saga_dir)?;

    if title.trim().is_empty() {
        return Err("La novela necesita un titulo".to_string());
    }

    // El archivo de la novela se nombra con su titulo, y si ya hay uno con ese
    // nombre se le anade un numero para no pisarlo.
    let base = nombre_de_archivo(&title);
    let mut nombre = format!("{}.aer", base);
    let mut intento = 2;
    while novels_dir(saga_dir).join(&nombre).exists() {
        nombre = format!("{}-{}.aer", base, intento);
        intento += 1;
    }

    let archivo = novels_dir(saga_dir).join(&nombre);
    let conn = Connection::open(&archivo)
        .map_err(|e| format!("No se pudo crear el archivo de la novela: {}", e))?;

    inicializar_novela(
        &conn,
        title.trim(),
        author.as_deref().unwrap_or(""),
        genre.as_deref(),
        synopsis.as_deref(),
    )?;

    drop(conn);

    let ahora = chrono::Utc::now().to_rfc3339();
    manifiesto.novels.push(SagaManifestNovel {
        id: Uuid::new_v4().to_string(),
        title: title.trim().to_string(),
        file: format!("{}/{}", NOVELS_DIR, nombre),
        author,
        genre,
        synopsis,
        sort_order: manifiesto.novels.len() as i64,
        created_at: Some(ahora.clone()),
        updated_at: Some(ahora.clone()),
    });
    manifiesto.updated_at = Some(ahora);

    escribir_manifiesto(saga_dir, &manifiesto)?;

    Ok(saga_desde_manifiesto(saga_dir, &manifiesto))
}

/// Cambia el titulo de una novela de la saga.
///
/// Se cambian los dos lados: la ficha de la saga y los metadatos de la novela,
/// para que el titulo sea el mismo dentro y fuera.
#[tauri::command]
pub fn rename_saga_novel(saga_path: String, novel_id: String, title: String) -> Result<Saga, String> {
    let saga_dir = Path::new(&saga_path);
    let mut manifiesto = leer_manifiesto(saga_dir)?;

    if title.trim().is_empty() {
        return Err("La novela necesita un titulo".to_string());
    }

    let Some(novela) = manifiesto
        .novels
        .iter_mut()
        .find(|n| n.id == novel_id)
    else {
        return Err("La novela no esta en esta saga".to_string());
    };

    novela.title = title.trim().to_string();
    novela.updated_at = Some(chrono::Utc::now().to_rfc3339());
    manifiesto.updated_at = novela.updated_at.clone();

    let archivo = saga_dir.join(&novela.file.clone());
    renombrar_novela_en_disco(&archivo, &novela.title);

    escribir_manifiesto(saga_dir, &manifiesto)?;

    Ok(saga_desde_manifiesto(saga_dir, &manifiesto))
}

/// Cambia el titulo guardado en el archivo de la novela.
///
/// El archivo puede estar abierto en la aplicacion, asi que el cambio es "lo
/// mejor posible": si la base de datos esta bloqueada, el titulo de la saga
/// sigue siendo el bueno y la novela se titula al abrirla.
fn renombrar_novela_en_disco(novela_path: &Path, titulo: &str) {
    let Ok(conn) = Connection::open(novela_path) else {
        return;
    };
    conn.busy_timeout(std::time::Duration::from_secs(5))
        .ok();
    let _ = conn.execute(
        "UPDATE project_metadata SET title = ?1, updated_at = CURRENT_TIMESTAMP WHERE id = (SELECT id FROM project_metadata LIMIT 1);",
        [titulo],
    );
}

/// Cambia el orden en el que se muestran las novelas de la saga.
///
/// Se mandan los identificadores en el orden nuevo; las novelas que no esten
/// en la lista se quedan despues, en el orden que tenian.
#[tauri::command]
pub fn reorder_saga_novels(saga_path: String, novel_ids: Vec<String>) -> Result<Saga, String> {
    let saga_dir = Path::new(&saga_path);
    let mut manifiesto = leer_manifiesto(saga_dir)?;

    let mut orden: Vec<String> = Vec::new();
    for id in novel_ids {
        if !orden.contains(&id) && manifiesto.novels.iter().any(|n| n.id == id) {
            orden.push(id);
        }
    }
    for novela in &manifiesto.novels {
        if !orden.contains(&novela.id) {
            orden.push(novela.id.clone());
        }
    }

    let mut posicion = 0i64;
    for id in &orden {
        if let Some(novela) = manifiesto.novels.iter_mut().find(|n| &n.id == id) {
            novela.sort_order = posicion;
            posicion += 1;
        }
    }

    manifiesto.novels.sort_by_key(|n| n.sort_order);
    manifiesto.updated_at = Some(chrono::Utc::now().to_rfc3339());

    escribir_manifiesto(saga_dir, &manifiesto)?;

    Ok(saga_desde_manifiesto(saga_dir, &manifiesto))
}

/// Quita una novela de la saga.
///
/// Con `delete_files` a true tambien se borra del disco el archivo de la
/// novela y sus copias de seguridad; si no, la novela se queda guardada y se
/// puede volver a anadir a otra saga.
#[tauri::command]
pub fn remove_saga_novel(
    saga_path: String,
    novel_id: String,
    delete_files: bool,
) -> Result<Saga, String> {
    let saga_dir = Path::new(&saga_path);
    let mut manifiesto = leer_manifiesto(saga_dir)?;

    let Some(posicion) = manifiesto.novels.iter().position(|n| n.id == novel_id) else {
        return Err("La novela no esta en esta saga".to_string());
    };

    let novela = manifiesto.novels.remove(posicion);

    if delete_files {
        let archivo = saga_dir.join(&novela.file);
        borrar_backups_de_novela(&archivo);
        if archivo.exists() {
            fs::remove_file(&archivo)
                .map_err(|e| format!("No se pudo eliminar el archivo de la novela: {}", e))?;
        }
    } else {
        // La novela sale de la saga, asi que deja de compartir su universo: se
        // le devuelve una copia para que no se quede vacia.
        devolver_universo_a_la_novela(&saga_dir.join(&novela.file), saga_dir)?;
    }

    // El orden se renumera para que no queden huecos.
    for (indice, novela) in manifiesto.novels.iter_mut().enumerate() {
        novela.sort_order = indice as i64;
    }
    manifiesto.updated_at = Some(chrono::Utc::now().to_rfc3339());

    escribir_manifiesto(saga_dir, &manifiesto)?;

    Ok(saga_desde_manifiesto(saga_dir, &manifiesto))
}

/// Quita una novela de la lista de una saga sin tocar sus archivos.
///
/// Se usa cuando la novela se borra desde su propio espacio de trabajo: la
/// saga no debe seguir apuntando a un archivo que ya no existe.
pub fn quitar_novela_del_manifiesto(
    saga_dir: &Path,
    novela_path: &Path,
) -> Result<(), String> {
    let Ok(mut manifiesto) = leer_manifiesto(saga_dir) else {
        return Ok(());
    };

    let antes = manifiesto.novels.len();
    manifiesto
        .novels
        .retain(|n| normalizar(&saga_dir.join(&n.file)) != normalizar(novela_path));

    if manifiesto.novels.len() == antes {
        return Ok(());
    }

    // El orden se renumera para que no queden huecos.
    for (indice, novela) in manifiesto.novels.iter_mut().enumerate() {
        novela.sort_order = indice as i64;
    }
    manifiesto.updated_at = Some(chrono::Utc::now().to_rfc3339());

    escribir_manifiesto(saga_dir, &manifiesto)
}

/// Borra la saga entera del disco, con todas sus novelas.
///
/// Tambien se borran las copias de seguridad de cada novela y la saga desaparece
/// de la lista de proyectos recientes.
#[tauri::command]
pub fn delete_saga(path: String) -> Result<(), String> {
    let saga_dir = Path::new(&path);

    let manifiesto = leer_manifiesto(saga_dir).ok();

    if let Some(manifiesto) = manifiesto {
        for novela in &manifiesto.novels {
            borrar_backups_de_novela(&saga_dir.join(&novela.file));
        }
    }

    if saga_dir.exists() {
        fs::remove_dir_all(saga_dir)
            .map_err(|e| format!("No se pudo eliminar la saga: {}", e))?;
    }

    remove_recent_project(saga_dir)?;

    Ok(())
}

/// Anade a la saga una novela que ya existia en la biblioteca.
///
/// Si la novela esta fuera de la saga, se copia dentro de ella para que la saga
/// sea autocontenida; si ya esta dentro, se apunta a su archivo.
///
/// Su universo pasa a ser el de la saga: las entradas, la linea temporal y los
/// calendarios dejan de ser suyos y pasan a ser de todas las novelas.
#[tauri::command]
pub fn attach_saga_novel(saga_path: String, novel_path: String) -> Result<Saga, String> {
    let saga_dir = Path::new(&saga_path);
    let mut manifiesto = leer_manifiesto(saga_dir)?;

    let archivo = Path::new(&novel_path);
    if !archivo.exists() {
        return Err("El archivo de la novela no existe".to_string());
    }

    // La novela ya puede estar en la saga: no se anade dos veces.
    let ya_esta = manifiesto
        .novels
        .iter()
        .any(|n| normalizar(&saga_dir.join(&n.file)) == normalizar(archivo));
    if ya_esta {
        return Err("Esa novela ya esta en la saga".to_string());
    }

    // El archivo tiene que vivir dentro de la saga: si esta fuera, la saga se
    // quedaria con una novela que no puede abrir.
    let dentro = archivo.starts_with(saga_dir);
    let (file, destino) = if dentro {
        (
            archivo
                .strip_prefix(saga_dir)
                .unwrap_or(archivo)
                .to_string_lossy()
                .to_string(),
            archivo.to_path_buf(),
        )
    } else {
        // Si esta fuera, se copia dentro de la saga para que la saga sea
        // autocontenida.
        let nombre = archivo
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "novela.aer".to_string());
        let destino = novels_dir(saga_dir).join(&nombre);
        fs::copy(archivo, &destino)
            .map_err(|e| format!("No se pudo copiar la novela a la saga: {}", e))?;
        (format!("{}/{}", NOVELS_DIR, nombre), destino)
    };

    // El universo de la novela pasa a ser de la saga: todas las novelas que la
    // formen veran las mismas entidades, el mismo calendario y la misma linea
    // temporal.
    pasar_universo_a_la_saga(&destino, saga_dir)?;

    let (titulo, autor, genero, sinopsis) = leer_datos_de_novela(&destino);
    let ahora = chrono::Utc::now().to_rfc3339();

    manifiesto.novels.push(SagaManifestNovel {
        id: Uuid::new_v4().to_string(),
        title: titulo,
        file,
        author: autor,
        genre: genero,
        synopsis: sinopsis,
        sort_order: manifiesto.novels.len() as i64,
        created_at: Some(ahora.clone()),
        updated_at: Some(ahora.clone()),
    });
    manifiesto.updated_at = Some(ahora);

    escribir_manifiesto(saga_dir, &manifiesto)?;

    Ok(saga_desde_manifiesto(saga_dir, &manifiesto))
}

/// Lee el titulo y los datos de una novela de su propio archivo.
fn leer_datos_de_novela(novela_path: &Path) -> (String, Option<String>, Option<String>, Option<String>) {
    let Ok(conn) = Connection::open_with_flags(novela_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .or_else(|_| Connection::open(novela_path))
    else {
        return (
            novela_path
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| "Novela".to_string()),
            None,
            None,
            None,
        );
    };

    conn.query_row(
        "SELECT title, author, genre, synopsis FROM project_metadata LIMIT 1;",
        [],
        |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, Option<String>>(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, Option<String>>(3)?,
            ))
        },
    )
    .unwrap_or_else(|_| {
        (
            novela_path
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| "Novela".to_string()),
            None,
            None,
            None,
        )
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Carpeta temporal para una prueba.
    fn carpeta_de_prueba(nombre: &str) -> PathBuf {
        let raiz = std::env::temp_dir().join(format!("aetheria-saga-{}-{}", nombre, Uuid::new_v4()));
        fs::create_dir_all(&raiz).unwrap();
        raiz
    }

    /// Crea una saga con una sola novela y devuelve la carpeta de la saga.
    fn saga_de_prueba(nombre: &str) -> (PathBuf, Saga) {
        let raiz = carpeta_de_prueba(nombre);
        let saga = create_saga(
            raiz.to_string_lossy().to_string(),
            "Cronicas de Aerthalon".to_string(),
            Some("Carmen's".to_string()),
            Some("Fantasy".to_string()),
            Some("La saga completa".to_string()),
        )
        .unwrap();

        (raiz, saga)
    }

    #[test]
    fn una_saga_se_crea_con_su_manifiesto_y_su_carpeta_de_novelas() {
        let (raiz, saga) = saga_de_prueba("crear");

        let carpeta = Path::new(&saga.path);
        assert!(carpeta.exists(), "la carpeta de la saga debe existir");
        assert_eq!(
            carpeta.extension().map(|e| e.to_string_lossy().to_string()),
            Some(SAGA_EXTENSION.to_string()),
            "la carpeta es .aersaga"
        );
        assert!(
            manifest_path(carpeta).exists(),
            "el manifiesto debe estar escrito"
        );
        assert!(
            novels_dir(carpeta).exists(),
            "la carpeta de novelas debe existir"
        );
        assert_eq!(saga.title, "Cronicas de Aerthalon");
        assert!(saga.novels.is_empty(), "una saga nueva no tiene novelas");

        let _ = fs::remove_dir_all(&raiz);
    }

    #[test]
    fn una_novela_de_la_saga_es_un_proyecto_completo() {
        let (raiz, saga) = saga_de_prueba("novela");

        let saga = create_saga_novel(
            saga.path.clone(),
            "El despertar de los antiguos".to_string(),
            Some("Carmen's".to_string()),
            Some("Fantasy".to_string()),
            None,
        )
        .unwrap();

        assert_eq!(saga.novels.len(), 1, "la saga tiene una novela");
        let novela = &saga.novels[0];
        assert_eq!(novela.title, "El despertar de los antiguos");

        // El archivo existe y es una base de datos con el esquema del proyecto.
        let archivo = Path::new(&novela.path);
        assert!(archivo.exists(), "el archivo de la novela debe existir");

        let conn = Connection::open(archivo).unwrap();
        let titulo: String = conn
            .query_row("SELECT title FROM project_metadata LIMIT 1;", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(titulo, "El despertar de los antiguos");

        let tablas: i32 = conn
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'manuscript_nodes';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(tablas, 1, "la novela tiene el esquema de las novelas");

        let _ = fs::remove_dir_all(&raiz);
    }

    #[test]
    fn dos_novelas_con_el_mismo_titulo_no_se_pisan() {
        let (raiz, saga) = saga_de_prueba("repetidas");

        let saga = create_saga_novel(saga.path.clone(), "El despertar".to_string(), None, None, None)
            .unwrap();
        let saga = create_saga_novel(saga.path.clone(), "El despertar".to_string(), None, None, None)
            .unwrap();

        assert_eq!(saga.novels.len(), 2, "las dos novelas estan en la saga");
        assert_ne!(
            saga.novels[0].path, saga.novels[1].path,
            "cada novela tiene su propio archivo"
        );
        assert!(Path::new(&saga.novels[0].path).exists());
        assert!(Path::new(&saga.novels[1].path).exists());

        let _ = fs::remove_dir_all(&raiz);
    }

    #[test]
    fn las_novelas_de_la_saga_se_pueden_ordenar() {
        let (raiz, saga) = saga_de_prueba("orden");

        let saga = create_saga_novel(saga.path.clone(), "Primera".to_string(), None, None, None).unwrap();
        let saga = create_saga_novel(saga.path.clone(), "Segunda".to_string(), None, None, None).unwrap();
        let saga = create_saga_novel(saga.path.clone(), "Tercera".to_string(), None, None, None).unwrap();

        let titulos: Vec<&str> = saga.novels.iter().map(|n| n.title.as_str()).collect();
        assert_eq!(titulos, vec!["Primera", "Segunda", "Tercera"]);

        // Se manda la tercera delante de la primera.
        let ids: Vec<String> = vec![
            saga.novels[2].id.clone(),
            saga.novels[0].id.clone(),
            saga.novels[1].id.clone(),
        ];
        let saga = reorder_saga_novels(saga.path.clone(), ids).unwrap();

        let titulos: Vec<&str> = saga.novels.iter().map(|n| n.title.as_str()).collect();
        assert_eq!(titulos, vec!["Tercera", "Primera", "Segunda"]);

        // Y el orden se guarda en el manifiesto.
        let saga = open_saga(saga.path.clone()).unwrap();
        let titulos: Vec<&str> = saga.novels.iter().map(|n| n.title.as_str()).collect();
        assert_eq!(titulos, vec!["Tercera", "Primera", "Segunda"]);

        let _ = fs::remove_dir_all(&raiz);
    }

    #[test]
    fn una_novela_renombrada_cambia_el_titulo_en_la_saga_y_en_su_archivo() {
        let (raiz, saga) = saga_de_prueba("renombrar");

        let saga = create_saga_novel(saga.path.clone(), "Titulo viejo".to_string(), None, None, None)
            .unwrap();
        let id = saga.novels[0].id.clone();
        let ruta = saga.novels[0].path.clone();

        let saga = rename_saga_novel(saga.path.clone(), id, "Titulo nuevo".to_string()).unwrap();
        assert_eq!(saga.novels[0].title, "Titulo nuevo");

        let conn = Connection::open(&ruta).unwrap();
        let titulo: String = conn
            .query_row("SELECT title FROM project_metadata LIMIT 1;", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(titulo, "Titulo nuevo", "el archivo tambien cambia");

        let _ = fs::remove_dir_all(&raiz);
    }

    #[test]
    fn quitar_una_novela_de_la_saga_no_borra_su_archivo() {
        let (raiz, saga) = saga_de_prueba("quitar");

        let saga = create_saga_novel(saga.path.clone(), "Se queda".to_string(), None, None, None).unwrap();
        let id = saga.novels[0].id.clone();
        let ruta = saga.novels[0].path.clone();

        let saga = remove_saga_novel(saga.path.clone(), id, false).unwrap();
        assert!(saga.novels.is_empty(), "la saga ya no tiene la novela");
        assert!(
            Path::new(&ruta).exists(),
            "el archivo se queda guardado en el disco"
        );

        let _ = fs::remove_dir_all(&raiz);
    }

    #[test]
    fn eliminar_una_novela_de_la_saga_borra_su_archivo() {
        let (raiz, saga) = saga_de_prueba("eliminar");

        let saga = create_saga_novel(saga.path.clone(), "Se va".to_string(), None, None, None).unwrap();
        let id = saga.novels[0].id.clone();
        let ruta = saga.novels[0].path.clone();

        let saga = remove_saga_novel(saga.path.clone(), id, true).unwrap();
        assert!(saga.novels.is_empty());
        assert!(!Path::new(&ruta).exists(), "el archivo se borra del disco");

        let _ = fs::remove_dir_all(&raiz);
    }

    #[test]
    fn borrar_la_saga_borra_sus_novelas() {
        let (raiz, saga) = saga_de_prueba("borrar");

        let saga = create_saga_novel(saga.path.clone(), "Primera".to_string(), None, None, None).unwrap();
        let ruta_novela = saga.novels[0].path.clone();
        let carpeta = saga.path.clone();

        delete_saga(carpeta.clone()).unwrap();

        assert!(!Path::new(&carpeta).exists(), "la carpeta de la saga se borra");
        assert!(
            !Path::new(&ruta_novela).exists(),
            "las novelas se borran con la saga"
        );

        let _ = fs::remove_dir_all(&raiz);
    }

    #[test]
    fn una_novela_de_la_biblioteca_se_puede_meter_en_una_saga() {
        let (raiz, saga) = saga_de_prueba("anadir");

        // Una novela de la biblioteca, fuera de la saga.
        let novela = raiz.join("la-novela.aer");
        let conn = Connection::open(&novela).unwrap();
        inicializar_novela(&conn, "La novela", "Autora", None, None).unwrap();
        drop(conn);

        let saga = attach_saga_novel(saga.path.clone(), novela.to_string_lossy().to_string()).unwrap();
        assert_eq!(saga.novels.len(), 1, "la novela entra en la saga");
        assert_eq!(saga.novels[0].title, "La novela");
        assert!(
            Path::new(&saga.novels[0].path).exists(),
            "el archivo de la novela sigue en su sitio"
        );

        let _ = fs::remove_dir_all(&raiz);
    }

    #[test]
    fn el_nombre_de_un_archivo_sale_del_titulo() {
        assert_eq!(nombre_de_archivo("El despertar de los antiguos"), "el-despertar-de-los-antiguos");
        assert_eq!(nombre_de_archivo("Crónicas de Aerthalon"), "crónicas-de-aerthalon");
        assert_eq!(nombre_de_archivo("   "), "saga");
        assert_eq!(nombre_de_archivo("CON"), "saga-con");
    }

    /// El frontend consume la saga en camelCase. Los campos de Rust son
    /// snake_case y el nombre en JSON lo decide `rename_all = "camelCase"`, asi
    /// que un renombrado accidental romperia el contrato en silencio.
    #[test]
    fn la_saga_se_sigue_serializando_en_camel_case() {
        let (raiz, saga) = saga_de_prueba("json");
        let saga =
            create_saga_novel(saga.path.clone(), "Primera".to_string(), None, None, None).unwrap();

        let valor = serde_json::to_value(&saga).unwrap();
        let objeto = valor.as_object().unwrap();

        for clave in [
            "id",
            "title",
            "author",
            "description",
            "genre",
            "synopsis",
            "path",
            "createdAt",
            "updatedAt",
            "novels",
        ] {
            assert!(objeto.contains_key(clave), "falta la clave {}", clave);
        }
        assert!(
            !objeto.contains_key("created_at"),
            "las claves no pueden ir en snake_case"
        );

        let novela = valor["novels"][0].as_object().unwrap();
        for clave in [
            "id",
            "title",
            "path",
            "author",
            "genre",
            "synopsis",
            "sortOrder",
            "createdAt",
            "updatedAt",
        ] {
            assert!(novela.contains_key(clave), "falta la clave {}", clave);
        }
        assert!(
            !novela.contains_key("sort_order"),
            "las claves no pueden ir en snake_case"
        );

        let _ = fs::remove_dir_all(&raiz);
    }

    // ── El universo compartido ───────────────────────────────────────────────

    /// Una novela de la biblioteca con una entidad en su propio universo.
    fn novela_con_entidad(ruta: &Path, nombre: &str) {
        let conn = Connection::open(ruta).unwrap();
        inicializar_novela(&conn, "La novela", "Autora", None, None).unwrap();
        conn.execute(
            "INSERT INTO universe_entries (id, category_id, entry_type, name) VALUES
                ('e-serena', 'cat-characters', 'character', ?1);",
            [nombre],
        )
        .unwrap();
    }

    #[test]
    fn la_saga_crea_su_archivo_de_datos_compartidos() {
        let (raiz, saga) = saga_de_prueba("compartido");

        let carpeta = Path::new(&saga.path);
        assert!(
            ruta_de_base_compartida(carpeta).exists(),
            "la saga tiene su archivo de datos compartidos"
        );

        let _ = fs::remove_dir_all(&raiz);
    }

    #[test]
    fn el_universo_de_una_novela_pasa_a_la_saga() {
        let (raiz, saga) = saga_de_prueba("migrar");

        // Una novela de la biblioteca con su propio universo.
        let novela = raiz.join("la-novela.aer");
        novela_con_entidad(&novela, "Serena");

        let saga =
            attach_saga_novel(saga.path.clone(), novela.to_string_lossy().to_string()).unwrap();
        assert_eq!(saga.novels.len(), 1);

        // La saga ya tiene la entidad.
        let compartida = Connection::open(ruta_de_base_compartida(Path::new(&saga.path))).unwrap();
        let nombre: String = compartida
            .query_row(
                "SELECT name FROM universe_entries WHERE id = 'e-serena';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(nombre, "Serena", "el universo pasa a la saga");

        // Y la novela se queda solo con su manuscrito.
        let conn = Connection::open(&saga.novels[0].path).unwrap();
        let entradas: i32 = conn
            .query_row("SELECT COUNT(*) FROM universe_entries;", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(entradas, 0, "la novela ya no tiene su propio universo");

        let _ = fs::remove_dir_all(&raiz);
    }

    /// Un bloque de prueba para la entrada de una novela.
    fn bloque_de_prueba(id: &str, orden: i32) -> WikiBlock {
        WikiBlock {
            id: id.into(),
            entry_id: "e-serena".into(),
            block_order: orden,
            block_type: "rich-text".into(),
            content: serde_json::json!({ "type": "rich-text", "html": "" }),
            width: "full".into(),
            title: None,
            created_at: "2026-01-01".into(),
            updated_at: "2026-01-01".into(),
        }
    }

    /// El universo puede ir y venir entre la novela y la saga sin duplicar sus
    /// bloques.
    ///
    /// Las copias comparan por identificador, asi que un bloque guardado tiene
    /// que conservar el suyo: si lo cambiara, cada viaje dejaria una fila vieja
    /// por ahi y la ficha se veria con los bloques repetidos.
    #[test]
    fn el_universo_no_se_duplica_al_viajar_entre_la_novela_y_la_saga() {
        let (raiz, saga) = saga_de_prueba("duplicar");

        // Una novela con una entrada y sus tres bloques.
        let novela = raiz.join("la-novela.aer");
        {
            let conn = Connection::open(&novela).unwrap();
            inicializar_novela(&conn, "La novela", "Autora", None, None).unwrap();
            conn.execute(
                "INSERT INTO universe_entries (id, category_id, entry_type, name) VALUES
                    ('e-serena', 'cat-characters', 'character', 'Serena');",
                [],
            )
            .unwrap();
            for (id, orden) in [("b0", 0), ("b1", 1), ("b2", 2)] {
                conn.execute(
                    "INSERT INTO universe_blocks (id, entry_id, block_order, block_type, content)
                     VALUES (?1, 'e-serena', ?2, 'rich-text', '{}');",
                    rusqlite::params![id, orden],
                )
                .unwrap();
            }
        }

        // El universo pasa a la saga.
        pasar_universo_a_la_saga(&novela, Path::new(&saga.path)).unwrap();

        // Desde la saga se reordena la entrada: el bloque del final pasa al
        // principio.
        {
            let saga_conn =
                Connection::open(ruta_de_base_compartida(Path::new(&saga.path))).unwrap();
            let bloques = vec![
                bloque_de_prueba("b2", 0),
                bloque_de_prueba("b0", 1),
                bloque_de_prueba("b1", 2),
            ];
            crate::commands::universe::guardar_bloques(
                &saga_conn,
                "e-serena",
                bloques,
                "2026-01-02",
            )
            .unwrap();
        }

        // El universo vuelve a la novela y de la novela a la saga.
        devolver_universo_a_la_novela(&novela, Path::new(&saga.path)).unwrap();
        pasar_universo_a_la_saga(&novela, Path::new(&saga.path)).unwrap();

        // Ni la saga ni la novela han acumulado bloques de mas.
        let saga_conn = Connection::open(ruta_de_base_compartida(Path::new(&saga.path))).unwrap();
        let en_la_saga: i32 = saga_conn
            .query_row(
                "SELECT COUNT(*) FROM universe_blocks WHERE entry_id = 'e-serena';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(en_la_saga, 3, "la saga no duplica los bloques");

        let conn = Connection::open(&novela).unwrap();
        let en_la_novela: i32 = conn
            .query_row(
                "SELECT COUNT(*) FROM universe_blocks WHERE entry_id = 'e-serena';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(en_la_novela, 0, "la novela se queda con su manuscrito");

        // Y el orden es el que se puso en la saga.
        let mut stmt = saga_conn
            .prepare(
                "SELECT id FROM universe_blocks WHERE entry_id = 'e-serena' ORDER BY block_order ASC;",
            )
            .unwrap();
        let orden: Vec<String> = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .unwrap()
            .filter_map(|r| r.ok())
            .collect();
        stmt.finalize().unwrap();
        assert_eq!(orden, vec!["b2", "b0", "b1"], "el orden sigue siendo el que se puso");

        let _ = fs::remove_dir_all(&raiz);
    }

    #[test]
    fn las_novelas_de_una_saga_ven_el_mismo_universo() {        let (raiz, saga) = saga_de_prueba("compartida");

        let saga = create_saga_novel(saga.path.clone(), "Primera".to_string(), None, None, None)
            .unwrap();
        let saga = create_saga_novel(saga.path.clone(), "Segunda".to_string(), None, None, None)
            .unwrap();
        let primera = saga.novels[0].path.clone();
        let segunda = saga.novels[1].path.clone();

        let state = AppState::new();
        crate::commands::project::open_project_impl(&state, &primera).unwrap();

        // Una entidad creada con la primera novela abierta vive en la saga.
        {
            let (_db, saga_guard) = state.conexiones().unwrap();
            let universo = saga_guard.as_ref().expect("la novela es de la saga");
            universo
                .conn
                .execute(
                    "INSERT INTO universe_entries (id, category_id, entry_type, name) VALUES
                        ('e-compartida', 'cat-characters', 'character', 'Serena');",
                    [],
                )
                .unwrap();
        }

        crate::commands::project::close_project_impl(&state).unwrap();
        crate::commands::project::open_project_impl(&state, &segunda).unwrap();

        // Y la segunda novela la ve igual.
        {
            let (_db, saga_guard) = state.conexiones().unwrap();
            let universo = saga_guard.as_ref().expect("la novela es de la saga");
            let nombre: String = universo
                .conn
                .query_row(
                    "SELECT name FROM universe_entries WHERE id = 'e-compartida';",
                    [],
                    |row| row.get(0),
                )
                .unwrap();
            assert_eq!(nombre, "Serena", "las novelas comparten el universo");
        }

        crate::commands::project::close_project_impl(&state).unwrap();
        let _ = fs::remove_dir_all(&raiz);
    }

    #[test]
    fn el_titulo_de_los_bloques_viaja_con_el_universo_de_la_saga() {
        let (raiz, saga) = saga_de_prueba("titulos");

        // Una novela de la biblioteca con una ficha y un bloque con titulo.
        let novela = raiz.join("la-novela.aer");
        let conn = Connection::open(&novela).unwrap();
        inicializar_novela(&conn, "La novela", "Autora", None, None).unwrap();
        conn.execute(
            "INSERT INTO universe_entries (id, category_id, entry_type, name) VALUES
                ('e-serena', 'cat-characters', 'character', 'Serena');",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO universe_blocks (id, entry_id, block_order, block_type, content, title)
             VALUES ('b1', 'e-serena', 0, 'rich-text', '{}', 'Aspecto');",
            [],
        )
        .unwrap();
        drop(conn);

        let saga =
            attach_saga_novel(saga.path.clone(), novela.to_string_lossy().to_string()).unwrap();

        // El bloque llega al archivo compartido con su titulo.
        let compartida = Connection::open(ruta_de_base_compartida(Path::new(&saga.path))).unwrap();
        let titulo: Option<String> = compartida
            .query_row(
                "SELECT title FROM universe_blocks WHERE id = 'b1';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(titulo.as_deref(), Some("Aspecto"), "el titulo pasa a la saga");

        let _ = fs::remove_dir_all(&raiz);
    }

    #[test]
    fn una_novela_que_sale_de_la_saga_se_queda_con_su_universo() {
        let (raiz, saga) = saga_de_prueba("salir");

        let saga = create_saga_novel(saga.path.clone(), "Primera".to_string(), None, None, None)
            .unwrap();
        let id = saga.novels[0].id.clone();
        let ruta = saga.novels[0].path.clone();

        // La saga tiene una entidad que la novela no tiene.
        {
            let conn = Connection::open(ruta_de_base_compartida(Path::new(&saga.path))).unwrap();
            conn.execute(
                "INSERT INTO universe_entries (id, category_id, entry_type, name) VALUES
                    ('e-compartida', 'cat-characters', 'character', 'Serena');",
                [],
            )
            .unwrap();
        }

        let saga = remove_saga_novel(saga.path.clone(), id, false).unwrap();
        assert!(saga.novels.is_empty(), "la novela sale de la saga");

        // La novela conserva el universo, para que no se quede vacia.
        let conn = Connection::open(&ruta).unwrap();
        let nombre: String = conn
            .query_row(
                "SELECT name FROM universe_entries WHERE id = 'e-compartida';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(nombre, "Serena", "la novela conserva el universo");

        // Y deja de ser parte de la saga, aunque su archivo siga dentro.
        assert!(
            carpeta_de_saga_de_novela(Path::new(&ruta)).is_none(),
            "la novela ya no es de la saga"
        );

        let _ = fs::remove_dir_all(&raiz);
    }

    /// El caso que resume el proposito de las sagas: dos novelas distintas que
    /// comparten el mismo mundo.
    #[test]
    fn una_novela_de_la_saga_calcula_sus_apariciones_con_el_universo_de_la_saga() {        let (raiz, saga) = saga_de_prueba("apariciones");

        let saga =
            create_saga_novel(saga.path.clone(), "Primera".to_string(), None, None, None).unwrap();
        let primera = saga.novels[0].path.clone();

        let state = AppState::new();
        crate::commands::project::open_project_impl(&state, &primera).unwrap();

        // La entidad vive en el archivo de la saga.
        {
            let (_db, saga_guard) = state.conexiones().unwrap();
            saga_guard
                .as_ref()
                .unwrap()
                .conn
                .execute(
                    "INSERT INTO universe_entries (id, category_id, entry_type, name) VALUES
                        ('e-serena', 'cat-characters', 'character', 'Serena');",
                    [],
                )
                .unwrap();
        }

        // Y la escena, en el archivo de la novela.
        {
            let (db_guard, _saga_guard) = state.conexiones().unwrap();
            let conn = db_guard.as_ref().unwrap();
            conn.execute(
                "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order) VALUES
                    ('cap-1', NULL, 'Capitulo I', 'chapter', 1),
                    ('esc-1', 'cap-1', 'La llegada', 'scene', 1);",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO scene_contents (node_id, content, plain_text) VALUES
                    ('esc-1', '<p>Serena llego.</p>', 'Serena llego.');",
                [],
            )
            .unwrap();
        }

        // Al guardar la escena, la aparicion se busca en el universo de la saga.
        {
            let (db_guard, saga_guard) = state.conexiones().unwrap();
            let conn = db_guard.as_ref().unwrap();
            let universo = saga_guard.as_ref().unwrap();
            crate::mentions::update_appearances_for_scene(
                conn,
                &universo.conn,
                "esc-1",
                "Serena llego.",
            )
            .unwrap();
        }

        // La aparicion queda en la novela, apuntando a la entidad de la saga.
        {
            let (db_guard, saga_guard) = state.conexiones().unwrap();
            let conn = db_guard.as_ref().unwrap();
            let apariciones: i32 = conn
                .query_row(
                    "SELECT COUNT(*) FROM entity_appearances WHERE entity_id = 'e-serena' AND scene_id = 'esc-1';",
                    [],
                    |row| row.get(0),
                )
                .unwrap();
            assert_eq!(
                apariciones, 1,
                "la aparicion se calcula con el universo de la saga"
            );

            // Y el Lore Master la encuentra: los nombres vienen de la saga y las
            // apariciones de la novela.
            let universo = saga_guard.as_ref().unwrap();
            let lore = crate::commands::lore::lore_appearances_impl(conn, &universo.conn).unwrap();
            assert_eq!(lore.by_entity["e-serena"].len(), 1);
            assert_eq!(lore.by_entity["e-serena"][0].scene_id, "esc-1");
        }

        crate::commands::project::close_project_impl(&state).unwrap();
        let _ = fs::remove_dir_all(&raiz);
    }

    #[test]
    fn al_borrar_la_novela_desde_su_espacio_sale_de_la_saga() {
        let (raiz, saga) = saga_de_prueba("borrar-novela");

        let saga =
            create_saga_novel(saga.path.clone(), "Primera".to_string(), None, None, None).unwrap();
        let ruta = PathBuf::from(&saga.novels[0].path);

        quitar_novela_del_manifiesto(Path::new(&saga.path), &ruta).unwrap();

        let saga = open_saga(saga.path.clone()).unwrap();
        assert!(saga.novels.is_empty(), "la saga ya no la lista");
        assert!(
            ruta.exists(),
            "el archivo se queda: lo borra su propio comando"
        );

        let _ = fs::remove_dir_all(&raiz);
    }
}
