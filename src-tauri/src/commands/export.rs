//! Exportacion del manuscrito a los formatos admitidos.

use super::*;

use tauri::Manager;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_fs::FilePath;

use crate::export::{ExportManuscript, ExportPart, ExportChapter, ExportScene, ExportOptions, export_as_html, export_as_markdown, export_as_docx, export_as_pdf, export_as_txt, export_preview_as_html, export_preview_as_markdown, export_preview_as_txt, strip_mentions};

pub(crate) fn build_export_manuscript(
    conn: &Connection,
    scene_ids: Option<Vec<String>>,
    revisions: Option<&std::collections::HashMap<String, String>>,
) -> Result<ExportManuscript, String> {

    // Get project metadata
    let mut meta_stmt = conn
        .prepare("SELECT title, author FROM project_metadata LIMIT 1;")
        .map_err(|e| e.to_string())?;

    let (title, author): (String, Option<String>) = meta_stmt
        .query_row([], |row| Ok((row.get(0)?, row.get(1)?)))
        .map_err(|e| format!("Error obteniendo metadatos: {}", e))?;

    // Get all nodes
    let mut nodes_stmt = conn
        .prepare("SELECT id, parent_id, title, type, synopsis FROM manuscript_nodes ORDER BY sort_order ASC;")
        .map_err(|e| e.to_string())?;

    let nodes: Vec<ManuscriptNode> = nodes_stmt
        .query_map([], |row| {
            Ok(ManuscriptNode {
                id: row.get(0)?,
                parent_id: row.get(1)?,
                title: row.get(2)?,
                r#type: row.get(3)?,
                synopsis: row.get(4)?,
                sort_order: 0,
                status: String::new(),
                color: None,
                tags: None,
                writing_goals: None,
                author_notes: None,
                created_at: None,
                updated_at: None,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    // Build hierarchy: parts -> chapters -> scenes
    let mut parts: Vec<ExportPart> = Vec::new();

    // Helper: recursively collect parts from a node (which could be a folder, part, or chapter)
    fn collect_parts(
        node: &ManuscriptNode,
        all_nodes: &[ManuscriptNode],
        conn: &Connection,
        scene_ids: &Option<Vec<String>>,
        revisions: Option<&std::collections::HashMap<String, String>>,
    ) -> Result<Vec<ExportPart>, String> {
        let mut parts = Vec::new();

        // Helper to check if a scene should be included
        let include_scene = |scene_id: &str| -> bool {
            match scene_ids {
                Some(ids) => ids.is_empty() || ids.contains(&scene_id.to_string()),
                None => true,
            }
        };

        // Direct chapters under this node
        let chapters: Vec<ExportChapter> = all_nodes
            .iter()
            .filter(|n| n.parent_id.as_ref() == Some(&node.id) && n.r#type == "chapter")
            .map(|chapter| {
                let scenes = all_nodes
                    .iter()
                    .filter(|s| s.parent_id.as_ref() == Some(&chapter.id) && s.r#type == "scene" && include_scene(&s.id))
                    .map(|scene| build_scene(scene, conn, revisions))
                    .filter_map(|r| r.ok())
                    .collect();
                ExportChapter {
                    title: chapter.title.clone(),
                    scenes,
                }
            })
            .collect();

        // If this node is a folder, recurse into child folders
        let child_parts: Vec<ExportPart> = if node.r#type == "folder" {
            all_nodes
                .iter()
                .filter(|n| n.parent_id.as_ref() == Some(&node.id) && n.r#type == "folder")
                .flat_map(|child_folder| collect_parts(child_folder, all_nodes, conn, scene_ids, revisions).unwrap_or_default())
                .collect()
        } else {
            Vec::new()
        };

        // If this node has chapters or is a folder with chapters, create a part
        if !chapters.is_empty() || !child_parts.is_empty() {
            let part = ExportPart {
                title: node.title.clone(),
                chapters,
            };
            parts.push(part);
        }

        parts.extend(child_parts);
        Ok(parts)
    }

    // Helper to check if a scene should be included
    let include_scene = |scene_id: &str| -> bool {
        match &scene_ids {
            Some(ids) => ids.is_empty() || ids.contains(&scene_id.to_string()),
            None => true,
        }
    };

    for node in &nodes {
        match node.r#type.as_str() {
            "part" | "folder" => {
                // part and folder both create export parts
                if let Ok(mut p) = collect_parts(&node, &nodes, conn, &scene_ids, revisions) {
                    parts.append(&mut p);
                }
            }
            "chapter" => {
                // Orphan chapter (no parent or parent is not a part/folder) - create a default part
                let parent_is_part_or_folder = node.parent_id
                    .as_ref()
                    .and_then(|pid| nodes.iter().find(|n| &n.id == pid))
                    .map(|n| n.r#type == "part" || n.r#type == "folder")
                    .unwrap_or(false);
                if !parent_is_part_or_folder {
                    let part = ExportPart {
                        title: "Sin parte".to_string(),
                        chapters: vec![build_chapter(&node, &nodes, conn, &scene_ids, revisions)?],
                    };
                    parts.push(part);
                }
            }
            "scene" => {
                // Scene without a valid parent - this is unusual but handle it
                if node.parent_id.is_none() && include_scene(&node.id) {
                    let scene = build_scene(&node, conn, revisions)?;
                    let chapter = ExportChapter {
                        title: "Sin capítulo".to_string(),
                        scenes: vec![scene],
                    };
                    let part = ExportPart {
                        title: "Sin parte".to_string(),
                        chapters: vec![chapter],
                    };
                    parts.push(part);
                }
            }
            _ => {}
        }
    }

    Ok(ExportManuscript { title, author, parts })
}

fn build_chapter(
    chapter_node: &ManuscriptNode,
    all_nodes: &[ManuscriptNode],
    conn: &Connection,
    scene_ids: &Option<Vec<String>>,
    revisions: Option<&std::collections::HashMap<String, String>>,
) -> Result<ExportChapter, String> {
    let include_scene = |scene_id: &str| -> bool {
        match scene_ids {
            Some(ids) => ids.is_empty() || ids.contains(&scene_id.to_string()),
            None => true,
        }
    };

    let mut scenes: Vec<ExportScene> = Vec::new();

    for node in all_nodes {
        if node.parent_id.as_ref() == Some(&chapter_node.id) && node.r#type == "scene" && include_scene(&node.id) {
            scenes.push(build_scene(node, conn, revisions)?);
        }
    }

    Ok(ExportChapter {
        title: chapter_node.title.clone(),
        scenes,
    })
}

/// Construye la escena que se va a exportar.
///
/// `revisions` permite elegir, para cada escena, una revision concreta en
/// lugar del contenido vivo. Si la escena no aparece en el mapa, o la revision
/// ya no existe, se exporta su texto actual.
fn build_scene(
    scene_node: &ManuscriptNode,
    conn: &Connection,
    revisions: Option<&std::collections::HashMap<String, String>>,
) -> Result<ExportScene, String> {
    let revision_id = revisions.and_then(|map| map.get(&scene_node.id));

    // Las menciones se guardan como `@Nombre` para poder escribirlas rapido en
    // el editor, pero al exportar solo debe quedar el nombre: el manuscrito
    // va a leerse, no a editarse.
    let content = strip_mentions(&resolve_scene_content(conn, &scene_node.id, revision_id.map(|value| value.as_str()))?);

    Ok(ExportScene {
        id: scene_node.id.clone(),
        title: scene_node.title.clone(),
        content,
        synopsis: scene_node.synopsis.clone(),
        author_notes: scene_node.author_notes.clone(),
    })
}

#[tauri::command]
pub fn export_preview(
    state: State<'_, AppState>,
    format: String,
    scene_ids: Option<Vec<String>>,
    options: ExportOptions,
    revisions: Option<std::collections::HashMap<String, String>>,
) -> Result<Vec<u8>, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    // La vista previa usa el mismo mapa de revisiones que la exportacion, para
    // que lo que se ve sea exactamente lo que se guarda.
    let manuscript = build_export_manuscript(conn, scene_ids, revisions.as_ref())?;

    match format.as_str() {
        "html" => Ok(export_preview_as_html(&manuscript, &options).into_bytes()),
        "markdown" => Ok(export_preview_as_markdown(&manuscript, &options).into_bytes()),
        "txt" => Ok(export_preview_as_txt(&manuscript, &options).into_bytes()),
        _ => Err(format!("Formato no soportado para preview: {}", format)),
    }
}

/// Exporta el manuscrito y lo guarda donde el usuario decida.
///
/// El dialogo de guardado se abre **desde Rust** a proposito. Si la ruta la
/// enviara el frontend, un webview comprometido (por ejemplo un XSS
/// almacenado en el manuscrito) podria escribir en cualquier ruta escribible
/// por el proceso: la carpeta Startup de Windows, la carpeta de inicio, otro
/// proyecto, un binario del sistema. Aqui la ruta la elige la persona en el
/// dialogo nativo del sistema operativo, y el backend es el unico que
/// escribe.
///
/// Devuelve la ruta escrita, o `None` si el usuario cancela el dialogo.
#[tauri::command]
pub async fn export_manuscript_to_file(
    app: tauri::AppHandle,
    format: String,
    scene_ids: Option<Vec<String>>,
    revisions: Option<std::collections::HashMap<String, String>>,
) -> Result<Option<String>, String> {
    // El manuscrito se construye en un hilo de trabajo: el mutex de la base de
    // datos es bloqueante y tomarlo dentro del runtime asincrono dejaria sin
    // respuesta al resto de comandos.
    let app_para_generar = app.clone();
    let (extension, bytes) =
        tauri::async_runtime::spawn_blocking(move || -> Result<(String, Vec<u8>), String> {
            let state = app_para_generar.state::<AppState>();
            let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
            let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

            let manuscript = build_export_manuscript(conn, scene_ids, revisions.as_ref())?;
            match format.as_str() {
                "html" => Ok(("html".to_string(), export_as_html(&manuscript).into_bytes())),
                "markdown" => Ok(("md".to_string(), export_as_markdown(&manuscript).into_bytes())),
                "docx" => Ok(("docx".to_string(), export_as_docx(&manuscript)?)),
                "pdf" => Ok(("pdf".to_string(), export_as_pdf(&manuscript))),
                "txt" => Ok(("txt".to_string(), export_as_txt(&manuscript).into_bytes())),
                _ => Err(format!("Formato no soportado: {}", format)),
            }
        })
        .await
        .map_err(|e| format!("Error exportando el manuscrito: {}", e))??;

    // El dialogo nativo se abre desde el backend, nunca con una ruta que
    // venga del frontend.
    let (tx, mut rx) = tauri::async_runtime::channel::<Option<FilePath>>(1);
    app.dialog()
        .file()
        .add_filter(extension.to_uppercase(), &[extension.as_str()])
        .set_file_name(format!("manuscript.{}", extension))
        .save_file(move |path| {
            // El callback es sincrono: `try_send` no espera y el canal solo
            // admite un mensaje.
            let _ = tx.try_send(path);
        });

    let Some(path) = rx.recv().await else {
        return Err("El dialogo se cerro".to_string());
    };

    let Some(path) = path else {
        // El usuario cancelo: no se escribe nada.
        return Ok(None);
    };

    let path = path
        .into_path()
        .map_err(|e| format!("La ruta elegida no es valida: {}", e))?;

    fs::write(&path, &bytes).map_err(|e| format!("Error guardando archivo: {}", e))?;

    Ok(Some(path.to_string_lossy().to_string()))
}

// ─── Universe Wiki Commands ──────────────────────────────────────────────────
