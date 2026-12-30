mod state;
mod database;
mod domain;
mod commands;
mod export;
mod backup;
mod mentions;
mod paths;
mod filepick;
mod speech;

use state::AppState;
use tauri::Manager;
// El evento de "cerrar" solo se emite en el escritorio: en Android la
// aplicacion se cierra con el boton de atras del sistema.
#[cfg(not(target_os = "android"))]
use tauri::Emitter;

/// Cada cuanto se revisa si el proyecto abierto tiene cambios sin respaldar.
const BACKUP_INTERVAL_SECS: u64 = 30;

/// Hilo que mantiene actualizado el backup principal del proyecto abierto.
///
/// El backup principal es un unico archivo que se sobrescribe: este hilo
/// comprueba si la base de datos ha cambiado desde la ultima copia y, si es
/// asi, la actualiza. Nunca genera archivos adicionales.
fn spawn_backup_worker(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        loop {
            std::thread::sleep(std::time::Duration::from_secs(BACKUP_INTERVAL_SECS));

            let Some(state) = app.try_state::<AppState>() else {
                continue;
            };
            if let Err(err) = commands::flush_pending_backup(&state) {
                eprintln!("[aetheria] No se pudo actualizar la copia de seguridad: {err}");
            }
        }
    });
}

/// Desactiva el menu contextual nativo de WebView2 en Windows.
///
/// WebView2 incrusta su propio menu contextual (con las sugerencias del corrector
/// ortografico nativo) y no hay forma de configurarlo desde `tauri.conf.json`:
/// Tauri 2 no reenvia el `with_default_context_menus` de wry, que es la via que
/// wry usa internamente para llamar a
/// `ICoreWebView2Settings::SetAreDefaultContextMenusEnabled(false)`.
///
/// Por eso se llama directamente a la API COM desde `with_webview`. La cadena
/// `controller() -> CoreWebView2() -> Settings() -> SetAreDefaultContextMenusEnabled()`
/// se apoya en metodos inherentes de los tipos de `webview2-com`, asi que no hace
/// falta declarar ese crate como dependencia: ya forma parte del arbol (a traves
/// de tauri, en la misma version) y el inference de Rust resuelve los tipos sin
/// necesidad de nombrarlos.
#[cfg(target_os = "windows")]
fn disable_native_context_menu(app: &tauri::AppHandle) {
    use tauri::Manager;

    for (_, window) in app.webview_windows() {
        if let Err(err) = window.with_webview(|webview| {
            // Un panic dentro de este bloque abortaria el arranque de la app:
            // se captura y se convierte en un aviso para poder seguir.
            let resultado = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                // SAFETY: `with_webview` ejecuta este bloque en el hilo que
                // posee el WebView2, donde COM ya esta inicializado por
                // WebView2, asi que las llamadas a `ICoreWebView2Controller`
                // son validas aqui. La referencia al controlador se libera al
                // terminar el bloque, de modo que el puntero nunca sobrevive
                // a su uso.
                unsafe {
                    let controller = webview.controller();
                    match controller.CoreWebView2() {
                        Ok(core_webview) => match core_webview.Settings() {
                            Ok(settings) => {
                                if let Err(err) = settings.SetAreDefaultContextMenusEnabled(false) {
                                    eprintln!("[aetheria] No se pudo desactivar el menu nativo: {err:?}");
                                }
                            }
                            Err(err) => eprintln!("[aetheria] ICoreWebView2Settings no disponible: {err:?}"),
                        },
                        Err(err) => eprintln!("[aetheria] ICoreWebView2 no disponible: {err:?}"),
                    }
                }
            }));

            if let Err(panic) = resultado {
                eprintln!("[aetheria] Panic al desactivar el menu nativo: {panic:?}");
            }
        }) {
            eprintln!("[aetheria] with_webview fallo: {err:?}");
        }
    }
}

/// Arranque de la aplicacion.
///
/// En movil esta funcion no se llama como un `main`: la biblioteca nativa la
/// carga el WebView a traves de JNI, y para eso hace falta el punto de
/// entrada que genera `tauri::mobile_entry_point`. Sin el, el APK compila
/// pero no arranca.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::new())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(speech::init())
        .setup(|app| {
            // Carpeta de datos de la aplicacion. En el escritorio es la de
            // configuracion del usuario, como siempre; en Android es el
            // directorio privado del sandbox. Se resuelve antes de leer los
            // ajustes, porque los ajustes viven ahi.
            if let Err(err) = paths::init(app.handle()) {
                eprintln!("[aetheria] No se pudo preparar la carpeta de datos: {err}");
            }

            // Restaura el tamano de ventana guardado, si el usuario lo pidio.
            // En Android no hay ventana que dimensionar: el tamano lo pone el
            // sistema y el webview ocupa la pantalla entera.
            #[cfg(not(target_os = "android"))]
            {
                let app_settings = commands::read_app_settings();
                if app_settings.restore_window_on_start && !app_settings.window_fullscreen {
                    if let Some(window) = app.get_webview_window("main") {
                        let _ = window.set_size(tauri::LogicalSize::new(
                            f64::from(app_settings.window_width),
                            f64::from(app_settings.window_height),
                        ));
                    }
                }
            }

            // El menu contextual de WebView2 se desactiva en la capa nativa para
            // que nunca aparezca, ni siquiera antes de que React monte el menu
            // propio de Aetheris.
            #[cfg(target_os = "windows")]
            disable_native_context_menu(app.handle());

            // Copia de seguridad periodica del proyecto abierto.
            spawn_backup_worker(app.handle().clone());

            Ok(())
        })
        .on_window_event(|window, event| {
            // Si el usuario ha pedido confirmacion al cerrar, se bloquea el
            // cierre y se avisa al frontend para que lo pregunte.
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                // En Android la aplicacion se cierra con el boton de atras del
                // sistema y eso no se puede bloquear sin dejar al usuario
                // atrapado: la confirmacion al cerrar es cosa del escritorio.
                #[cfg(target_os = "android")]
                let _ = &api;

                #[cfg(not(target_os = "android"))]
                {
                    let app_settings = commands::read_app_settings();

                    if app_settings.confirm_before_close
                        && !commands::ALLOW_CLOSE.load(std::sync::atomic::Ordering::Relaxed)
                    {
                        api.prevent_close();
                        let _ = window.emit("aetheria://close-requested", ());
                    }
                }

                // Ultima copia de seguridad antes de que la app se cierre.
                if let Some(state) = window.try_state::<AppState>() {
                    let _ = commands::flush_pending_backup(&state);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            // Proyecto
            commands::create_project,
            commands::open_project,
            commands::get_project_migration_info,
            commands::close_project,
            commands::reset_project,
            commands::delete_project,
            commands::get_project_settings,
            commands::update_project_settings,
            commands::update_project_metadata,
            commands::get_project_progress,
            commands::get_recent_projects,
            commands::add_recent_project,
            // Sagas: el contenedor que agrupa varias novelas
            commands::create_saga,
            commands::open_saga,
            commands::get_open_saga,
            commands::get_local_library,
            commands::get_saga_shared_data,
            commands::update_saga,
            commands::create_saga_novel,
            commands::rename_saga_novel,
            commands::reorder_saga_novels,
            commands::remove_saga_novel,
            commands::attach_saga_novel,
            commands::delete_saga,
            // Diccionario personal del corrector
            commands::get_personal_dictionary,
            commands::add_personal_dictionary_word,
            commands::remove_personal_dictionary_word,
            // Universo
            commands::get_universe,
            commands::get_universe_data,
            commands::save_universe_data,
            commands::create_universe_entry,
            commands::update_universe_entry,
            commands::delete_universe_entry,
            commands::create_universe_category,
            commands::update_universe_category,
            commands::delete_universe_category,
            commands::create_universe_relation,
            commands::delete_universe_relation,
            // Manuscrito
            commands::get_manuscript_nodes,
            commands::create_manuscript_node,
            commands::update_manuscript_node,
            commands::delete_manuscript_node,
            // Escenas
            commands::get_scene_content,
            commands::update_scene_content,
            commands::merge_scenes,
            commands::split_scene_at_cursor,
            commands::split_scene_by_selection,
            commands::get_scene_plain_text,
            // Revisiones
            commands::create_scene_revision,
            commands::list_scene_revisions,
            commands::list_project_scene_revisions,
            commands::get_scene_revision,
            commands::restore_scene_revision,
            commands::delete_scene_revision,
            // Métricas de escritura
            commands::get_writing_metrics,
            commands::get_daily_goal_progress,
            commands::set_daily_goal,
            // Análisis de estilo del manuscrito
            commands::get_style_report,
            // Actualizaciones de la aplicación
            commands::check_app_update,
            commands::install_app_update,
            // Copias de seguridad
            commands::create_snapshot,
            commands::list_snapshots,
            commands::restore_snapshot,
            commands::get_backup_status,
            // Linea de tiempo y calendarios
            commands::get_timeline_events,
            commands::create_timeline_event,
            commands::update_timeline_event,
            commands::delete_timeline_event,
            commands::get_calendars,
            commands::create_calendar,
            commands::update_calendar,
            commands::delete_calendar,
            // Ajustes, pestanas y espacio de trabajo
            commands::get_app_settings,
            commands::save_app_settings,
            commands::get_tab_state,
            commands::save_tab_state,
            commands::get_workspace_state,
            commands::save_workspace_state,
            commands::reveal_app_folder,
            commands::close_window,
            // Exportacion
            commands::export_manuscript_to_file,
            commands::export_preview,
            // Busqueda global
            commands::search_all,
            // Dictado por voz
            commands::speech_start,
            commands::speech_stop,
            commands::speech_status,
            commands::speech_open_settings,
            // Recursos adjuntos
            commands::upload_asset,
            commands::get_asset,
            commands::read_local_asset,
            // Personajes y lore
            commands::get_character_tracking,
            commands::rebuild_character_tracking,
            commands::get_chapters_info,
            commands::get_scenes_for_character,
            commands::get_lore_appearances,
            commands::auto_convert_mentions,
            // Corkboard
            commands::get_corkboard_data,
            commands::get_tags,
            commands::create_tag,
            commands::update_tag,
            commands::delete_tag,
            commands::set_node_synopsis,
            commands::set_node_status,
            commands::set_node_tags,
            mentions::set_scene_entity,
            mentions::rebuild_appearances,
            // Mover nodos por el arbol
            commands::move_manuscript_node,
            commands::restore_node_order,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

