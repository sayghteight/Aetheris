//! Actualizaciones de la aplicacion: canales estable y beta.
//!
//! Las versiones se publican como releases de GitHub. Una version marcada como
//! *Pre-release* forma parte del canal beta; el resto, del canal estable.
//!
//! Para saber que version hay en cada canal se consulta la API de GitHub. Para
//! instalarla se usa el actualizador de Tauri, al que se le pasa la direccion
//! concreta del manifiesto (`latest.json`) de esa release: no sirve la de
//! "latest" de GitHub cuando se busca una beta, porque "latest" nunca apunta a
//! una pre-release.

use super::*;
use regex::Regex;
use serde::Deserialize;
use std::cmp::Ordering;
use std::sync::OnceLock;
use tauri::Emitter;
use tauri_plugin_updater::UpdaterExt;

/// Propietario del repositorio donde se publican las versiones.
const REPO_OWNER: &str = "sayghteight";

/// Repositorio donde se publican las versiones.
const REPO_NAME: &str = "Aetheris";

/// API de releases de GitHub.
const RELEASES_API: &str =
    "https://api.github.com/repos/sayghteight/Aetheris/releases?per_page=30";

/// Feed de releases de GitHub.
///
/// Es la alternativa a la API: lo sirve github.com sin el limite de 60
/// peticiones por hora y IP que tiene la API sin iniciar sesion. Solo trae las
/// diez ultimas releases, asi que sirve para saber cual es la ultima de cada
/// canal, que es lo que se necesita.
const RELEASES_FEED: &str = "https://github.com/sayghteight/Aetheris/releases.atom";

/// Nombre del manifiesto que publica el actualizador de Tauri.
const MANIFEST_NAME: &str = "latest.json";

/// Evento que avisa al frontend del progreso de la descarga.
pub const UPDATE_PROGRESS_EVENT: &str = "aetheria://update-progress";

/// Release de GitHub, con lo justo para elegirla y contarla.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(super) struct GithubRelease {
    /// Etiqueta de la release, del tipo `app-v0.2.2`.
    pub(super) tag_name: String,
    /// Si GitHub la marca como *Pre-release*.
    #[serde(default)]
    pub(super) prerelease: bool,
    /// Si la release sigue siendo un borrador.
    #[serde(default)]
    pub(super) draft: bool,
    /// Pagina de la release en el navegador.
    #[serde(default)]
    pub(super) html_url: String,
    /// Fecha de publicacion.
    #[serde(default)]
    pub(super) published_at: Option<String>,
    /// Cuerpo de la release: las notas de la version.
    #[serde(default)]
    pub(super) body: Option<String>,
}

// ─── Consulta de las releases ─────────────────────────────────────────────────

/// Descarga la lista de releases publicadas en GitHub.
///
/// Se consulta la API, que da los datos completos, y si falla se recurre al
/// feed de releases: sin iniciar sesion la API solo deja 60 peticiones por
/// hora y IP, una cuota que se agota enseguida, mientras que el feed no tiene
/// limite.
///
/// GitHub exige una cabecera `User-Agent`, asi que no se puede dejar la que
/// pone el cliente por defecto.
fn fetch_releases() -> Result<Vec<GithubRelease>, String> {
    match fetch_releases_de_la_api() {
        Ok(releases) => Ok(releases),
        Err(error) => fetch_releases_del_feed().map_err(|error_feed| {
            format!("{error} Tampoco se pudo leer el feed de releases: {error_feed}")
        }),
    }
}

/// Descarga las releases con la API de GitHub.
fn fetch_releases_de_la_api() -> Result<Vec<GithubRelease>, String> {
    let cliente = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .user_agent(format!("Aetheria/{}", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| format!("No se pudo preparar la consulta: {e}"))?;

    let respuesta = cliente
        .get(RELEASES_API)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .map_err(|e| format!("No se pudo contactar con GitHub: {e}"))?;

    let estado = respuesta.status();
    if !estado.is_success() {
        return Err(error_de_github(&respuesta));
    }

    respuesta
        .json::<Vec<GithubRelease>>()
        .map_err(|e| format!("No se pudo leer la respuesta de GitHub: {e}"))
}

/// Explica el fallo de GitHub.
///
/// Sin iniciar sesion la API de GitHub deja 60 peticiones por hora y IP. Cuando
/// esa cuota se agota responde con un 403 que no dice nada, asi que se lee la
/// cabecera que indica cuando se vuelve a poder preguntar.
fn error_de_github(respuesta: &reqwest::blocking::Response) -> String {
    let estado = respuesta.status();

    if estado.as_u16() == 403 {
        if let Some(reinicio) = respuesta
            .headers()
            .get("x-ratelimit-reset")
            .and_then(|valor| valor.to_str().ok())
            .and_then(|valor| valor.parse::<i64>().ok())
        {
            if let Some(momento) = chrono::DateTime::from_timestamp(reinicio, 0) {
                let hora = momento
                    .with_timezone(&chrono::Local)
                    .format("%H:%M")
                    .to_string();

                return format!(
                    "GitHub ha limitado las consultas (60 por hora sin iniciar sesion). Se podra volver a comprobar a las {hora}."
                );
            }
        }
    }

    format!(
        "GitHub respondio con {} ({}).",
        estado.as_u16(),
        estado.canonical_reason().unwrap_or("sin motivo")
    )
}

/// Descarga las releases con el feed de GitHub.
///
/// Lo sirve github.com sin limite de peticiones, asi que la comprobacion sigue
/// funcionando aunque la cuota de la API este agotada.
fn fetch_releases_del_feed() -> Result<Vec<GithubRelease>, String> {
    let cliente = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .user_agent(format!("Aetheria/{}", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| format!("No se pudo preparar la consulta del feed: {e}"))?;

    let respuesta = cliente
        .get(RELEASES_FEED)
        .send()
        .map_err(|e| format!("No se pudo contactar con GitHub: {e}"))?;

    let estado = respuesta.status();
    if !estado.is_success() {
        return Err(format!(
            "El feed de releases respondio con {} ({}).",
            estado.as_u16(),
            estado.canonical_reason().unwrap_or("sin motivo")
        ));
    }

    let xml = respuesta
        .text()
        .map_err(|e| format!("No se pudo leer el feed de releases: {e}"))?;

    Ok(releases_del_feed(&xml))
}

/// Los patrones del feed de releases, compilados una sola vez.
struct PatronesFeed {
    entrada: Regex,
    identificador: Regex,
    actualizado: Regex,
    enlace: Regex,
    contenido: Regex,
}

static PATRONES_FEED: OnceLock<PatronesFeed> = OnceLock::new();

fn patrones_feed() -> &'static PatronesFeed {
    PATRONES_FEED.get_or_init(|| PatronesFeed {
        entrada: Regex::new(r"(?s)<entry>(.*?)</entry>").unwrap(),
        identificador: Regex::new(r"<id>[^<]*/([^/<]+)</id>").unwrap(),
        actualizado: Regex::new(r"<updated>([^<]+)</updated>").unwrap(),
        enlace: Regex::new(r#"<link[^>]*href="([^"]+)""#).unwrap(),
        contenido: Regex::new(r"(?s)<content[^>]*>(.*?)</content>").unwrap(),
    })
}

/// Convierte el feed de releases de GitHub en la misma lista que da la API.
///
/// El feed no dice si una release es una pre-release, asi que se deduce de la
/// etiqueta: una version con sufijo (`0.2.3-beta.1`) lo es, que es la misma
/// regla que usa el script de publicacion.
pub(super) fn releases_del_feed(xml: &str) -> Vec<GithubRelease> {
    let patrones = patrones_feed();

    patrones
        .entrada
        .captures_iter(xml)
        .filter_map(|captura| {
            let cuerpo = &captura[1];

            let tag = patrones
                .identificador
                .captures(cuerpo)
                .map(|encontrado| encontrado[1].to_string())?;
            let version = version_from_tag(&tag);

            Some(GithubRelease {
                tag_name: tag,
                prerelease: version.contains('-'),
                draft: false,
                html_url: patrones
                    .enlace
                    .captures(cuerpo)
                    .map(|encontrado| encontrado[1].to_string())
                    .unwrap_or_default(),
                published_at: patrones
                    .actualizado
                    .captures(cuerpo)
                    .map(|encontrado| encontrado[1].to_string()),
                body: patrones
                    .contenido
                    .captures(cuerpo)
                    .map(|encontrado| notas_en_texto(&encontrado[1])),
            })
        })
        .collect()
}

/// Pasa las notas del feed (html escapado) a texto plano.
///
/// El panel de actualizaciones las enseña como texto, asi que se quitan las
/// etiquetas y se dejan los saltos de linea donde estaban los parrafos.
pub(super) fn notas_en_texto(html: &str) -> String {
    let desescapado = html
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&amp;", "&");

    let con_saltos = desescapado
        .replace("<br>", "\n")
        .replace("<br/>", "\n")
        .replace("</p>", "\n")
        .replace("</li>", "\n")
        .replace("</h1>", "\n")
        .replace("</h2>", "\n")
        .replace("</h3>", "\n")
        .replace("</h4>", "\n");

    let sin_tags = Regex::new(r"<[^>]+>")
        .unwrap()
        .replace_all(&con_saltos, "");

    sin_tags
        .lines()
        .map(|linea| linea.trim())
        .filter(|linea| !linea.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}

/// Elige la release que corresponde al canal.
///
/// GitHub devuelve las releases de la mas reciente a la mas antigua, asi que la
/// primera que encaja es la ultima del canal. Los borradores se descartan:
/// todavia no son públicas.
pub(super) fn pick_release(releases: &[GithubRelease], channel: UpdateChannel) -> Option<&GithubRelease> {
    releases
        .iter()
        .find(|release| !release.draft && release.prerelease == channel.is_prerelease())
}

/// Ultima version beta publicada, aunque el canal consultado sea el estable.
fn latest_beta(releases: &[GithubRelease]) -> Option<&GithubRelease> {
    pick_release(releases, UpdateChannel::Beta)
}

/// Version de la release a partir de su etiqueta (`app-v0.2.2` -> `0.2.2`).
pub(super) fn version_from_tag(tag: &str) -> String {
    let limpio = tag.trim();
    let sin_prefijo = limpio
        .strip_prefix("app-v")
        .or_else(|| limpio.strip_prefix('v'))
        .unwrap_or(limpio);
    sin_prefijo.to_string()
}

/// Direccion del manifiesto de una release concreta.
///
/// Se usa la etiqueta y no "latest" para instalar exactamente la version que se
/// le ha mostrado al usuario, y porque "latest" de GitHub nunca es una
/// pre-release.
fn manifest_url(release: &GithubRelease) -> String {
    format!(
        "https://github.com/{REPO_OWNER}/{REPO_NAME}/releases/download/{}/{MANIFEST_NAME}",
        release.tag_name
    )
}

// ─── Comparacion de versiones ────────────────────────────────────────────────

/// Separa el nucleo de la version de su parte de pre-release.
fn split_version(version: &str) -> (&str, Option<&str>) {
    match version.trim().split_once('-') {
        Some((nucleo, pre)) => (nucleo, Some(pre)),
        None => (version.trim(), None),
    }
}

/// Compara dos identificadores de pre-release, como hace semver.
fn compare_prerelease(a: &str, b: &str) -> Ordering {
    let mut izq = a.split('.');
    let mut der = b.split('.');

    loop {
        match (izq.next(), der.next()) {
            (None, None) => return Ordering::Equal,
            (None, Some(_)) => return Ordering::Less,
            (Some(_), None) => return Ordering::Greater,
            (Some(x), Some(y)) => {
                let orden = match (x.parse::<u64>(), y.parse::<u64>()) {
                    (Ok(p), Ok(q)) => p.cmp(&q),
                    // Un identificador numerico va antes que uno alfabetico.
                    (Ok(_), Err(_)) => Ordering::Less,
                    (Err(_), Ok(_)) => Ordering::Greater,
                    (Err(_), Err(_)) => x.cmp(y),
                };
                if orden != Ordering::Equal {
                    return orden;
                }
            }
        }
    }
}

/// Compara dos versiones con las reglas de semver.
///
/// Se implementa aqui para no anadir el crate `semver` al proyecto: solo hace
/// falta comparar la version instalada con la publicada.
pub(super) fn compare_versions(a: &str, b: &str) -> Ordering {
    let (nucleo_a, pre_a) = split_version(a);
    let (nucleo_b, pre_b) = split_version(b);

    let partes_a: Vec<u64> = nucleo_a
        .split('.')
        .map(|parte| parte.parse::<u64>().unwrap_or(0))
        .collect();
    let partes_b: Vec<u64> = nucleo_b
        .split('.')
        .map(|parte| parte.parse::<u64>().unwrap_or(0))
        .collect();

    for indice in 0..partes_a.len().max(partes_b.len()) {
        let x = partes_a.get(indice).copied().unwrap_or(0);
        let y = partes_b.get(indice).copied().unwrap_or(0);
        match x.cmp(&y) {
            Ordering::Equal => continue,
            otro => return otro,
        }
    }

    // Sin pre-release es mas nueva que con pre-release (semver).
    match (pre_a, pre_b) {
        (None, None) => Ordering::Equal,
        (None, Some(_)) => Ordering::Greater,
        (Some(_), None) => Ordering::Less,
        (Some(x), Some(y)) => compare_prerelease(x, y),
    }
}

// ─── Comandos ─────────────────────────────────────────────────────────────────

/// Indica que se ha comprobado el canal y que version hay disponible.
///
/// Si la release publicada no trae el manifiesto del actualizador, la version se
/// cuenta igualmente pero queda como no instalable: el usuario puede ir a la
/// pagina de la release a descargarla a mano.
#[tauri::command]
pub async fn check_app_update(
    channel: String,
    app: tauri::AppHandle,
) -> Result<AppUpdateInfo, String> {
    let canal = UpdateChannel::from_str(&channel)
        .ok_or_else(|| format!("Canal de actualizacion desconocido: {channel}"))?;
    let actual = app.package_info().version.to_string();

    let releases = tauri::async_runtime::spawn_blocking(fetch_releases)
        .await
        .map_err(|e| format!("No se pudieron pedir las versiones: {e}"))??;

    let beta = latest_beta(&releases)
        .map(|release| version_from_tag(&release.tag_name));
    let release = pick_release(&releases, canal);

    let Some(release) = release else {
        return Ok(AppUpdateInfo {
            channel: canal.as_str().to_string(),
            current_version: actual,
            latest_version: None,
            available: false,
            installable: false,
            prerelease: canal.is_prerelease(),
            notes: None,
            published_at: None,
            release_url: None,
            beta_version: beta,
            error: None,
        });
    };

    let version = version_from_tag(&release.tag_name);
    let hay_mas_nueva = compare_versions(&version, &actual) == Ordering::Greater;

    let mut info = AppUpdateInfo {
        channel: canal.as_str().to_string(),
        current_version: actual,
        latest_version: Some(version),
        available: hay_mas_nueva,
        installable: false,
        prerelease: release.prerelease,
        notes: release.body.clone(),
        published_at: release.published_at.clone(),
        release_url: Some(release.html_url.clone()),
        beta_version: beta,
        error: None,
    };

    if !hay_mas_nueva {
        return Ok(info);
    }

    // El actualizador comprueba la firma del paquete, asi que es el que dice si
    // la version se puede instalar de verdad.
    match resolve_update(&app, release).await {
        Ok(Some(update)) => {
            info.installable = true;
            info.latest_version = Some(update.version.to_string());
            if info.notes.is_none() {
                info.notes = update.body.clone();
            }
            if info.published_at.is_none() {
                info.published_at = update.date.map(|fecha| fecha.to_string());
            }
        }
        Ok(None) => {
            // El actualizador no ve nada nuevo: el manifiesto no existe o esta
            // por debajo de la version instalada.
            info.installable = false;
        }
        Err(error) => {
            info.installable = false;
            info.error = Some(error);
        }
    }

    Ok(info)
}

/// Descarga e instala la version del canal, y reinicia la aplicacion.
///
/// El progreso se manda al frontend con el evento `aetheria://update-progress`.
#[tauri::command]
pub async fn install_app_update(channel: String, app: tauri::AppHandle) -> Result<(), String> {
    let canal = UpdateChannel::from_str(&channel)
        .ok_or_else(|| format!("Canal de actualizacion desconocido: {channel}"))?;

    let releases = tauri::async_runtime::spawn_blocking(fetch_releases)
        .await
        .map_err(|e| format!("No se pudieron pedir las versiones: {e}"))??;

    let release = pick_release(&releases, canal)
        .ok_or_else(|| "No hay ninguna version publicada en este canal".to_string())?;

    let update = resolve_update(&app, release)
        .await?
        .ok_or_else(|| "No hay ninguna actualizacion que instalar".to_string())?;

    let progreso = app.clone();
    let fin = app.clone();
    update
        .download_and_install(
            move |descargados, total| {
                let _ = progreso.emit(
                    UPDATE_PROGRESS_EVENT,
                    UpdateProgress {
                        downloaded: descargados as u64,
                        total,
                    },
                );
            },
            move || {
                let _ = fin.emit("aetheria://update-ready", ());
            },
        )
        .await
        .map_err(|e| format!("No se pudo instalar la actualizacion: {e}"))?;

    // En Windows el instalador sustituye los archivos de la aplicacion, asi que
    // hay que reiniciarla para que se queden los nuevos. `restart` no vuelve.
    app.restart()
}

/// Consulta el actualizador de Tauri sobre el manifiesto de una release.
///
/// Devuelve `None` si el manifiesto no ofrece nada mas nuevo que lo que hay
/// instalado.
async fn resolve_update(
    app: &tauri::AppHandle,
    release: &GithubRelease,
) -> Result<Option<tauri_plugin_updater::Update>, String> {
    let manifiesto = manifest_url(release);
    let url = tauri::Url::parse(&manifiesto)
        .map_err(|e| format!("Direccion de actualizacion invalida: {e}"))?;

    let actualizador = app
        .updater_builder()
        .endpoints(vec![url])
        .map_err(|e| format!("No se pudo preparar el actualizador: {e}"))?
        .build()
        .map_err(|e| format!("No se pudo preparar el actualizador: {e}"))?;

    match actualizador.check().await {
        Ok(Some(update)) => Ok(Some(update)),
        Ok(None) => Ok(None),
        Err(error) => Err(format!("No se pudo comprobar la actualizacion: {error}")),
    }
}
