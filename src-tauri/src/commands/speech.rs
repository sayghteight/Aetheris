//! Los comandos del dictado por voz.
//!
//! `speech_start` pone el microfono a escuchar y `speech_stop` lo para.
//! Los trozos de voz no vuelven por aqui: llegan por el canal que el
//! frontend abre al empezar, que es lo que permite ver lo que se esta
//! oyendo mientras se dicta.

use serde_json::Value;
use tauri::{ipc::Channel, AppHandle};

// El estado del plugin solo se consulta en Android: en el escritorio no hay
// microfono que escuchar desde la aplicacion.
#[cfg(target_os = "android")]
use tauri::Manager;

/// Empieza a dictar.
///
/// El canal es por donde vuelve la voz: el plugin de Android escribe en el
/// lo que oye y el frontend lo va leyendo.
#[tauri::command]
pub async fn speech_start(
    app: AppHandle,
    language: String,
    channel: Channel<Value>,
) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let handle = app.state::<crate::speech::AndroidSpeech>().handle.clone();

        // El canal viaja como texto: es el mismo formato que usa el WebView
        // para los canales, asi que Kotlin lo reconoce sin mas.
        let canal = serde_json::to_value(&channel).map_err(|error| error.to_string())?;
        let carga = serde_json::json!({ "language": language, "channel": canal });

        handle
            .run_mobile_plugin_async::<Value>("start", carga)
            .await
            .map_err(|error| error.to_string())?;

        Ok(())
    }

    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, language, channel);
        Err("El dictado por voz todavia no esta disponible en el escritorio.".to_string())
    }
}

/// Deja de dictar.
#[tauri::command]
pub async fn speech_stop(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let handle = app.state::<crate::speech::AndroidSpeech>().handle.clone();

        handle
            .run_mobile_plugin_async::<Value>("stop", serde_json::json!({}))
            .await
            .map_err(|error| error.to_string())?;

        Ok(())
    }

    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(())
    }
}

/// En que estado esta el permiso del microfono.
///
/// `granted` (concedido), `prompt` (se puede pedir) o `denied` (el
/// usuario lo ha rechazado y Android ya no mostraria el dialogo).
#[tauri::command]
pub async fn speech_status(app: AppHandle) -> Result<String, String> {
    #[cfg(target_os = "android")]
    {
        let handle = app.state::<crate::speech::AndroidSpeech>().handle.clone();

        let estado = handle
            .run_mobile_plugin_async::<Value>("status", serde_json::json!({}))
            .await
            .map_err(|error| error.to_string())?;

        Ok(estado
            .get("permission")
            .and_then(|valor| valor.as_str())
            .unwrap_or("prompt")
            .to_string())
    }

    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok("prompt".to_string())
    }
}

/// Abre los ajustes de la aplicacion en Android.
///
/// Es la salida cuando el microfono esta denegado: Android deja de
/// mostrar el dialogo y solo se puede cambiar desde los ajustes.
#[tauri::command]
pub async fn speech_open_settings(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let handle = app.state::<crate::speech::AndroidSpeech>().handle.clone();

        handle
            .run_mobile_plugin_async::<Value>("openSettings", serde_json::json!({}))
            .await
            .map_err(|error| error.to_string())?;

        Ok(())
    }

    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(())
    }
}
