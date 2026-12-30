//! El dictado por voz.
//!
//! En Android el WebView del sistema no trae la API de voz: Chromium la
//! desactiva para los WebView, asi que dentro de la aplicacion no hay
//! manera de reconocer la voz con el navegador. Lo que si hay es el motor
//! del sistema, `SpeechRecognizer`, que se llama desde una clase de Kotlin.
//!
//! Tauri ofrece el puente para eso: el plugin se registra en el arranque de
//! la aplicacion y los comandos (`speech_start`, `speech_stop`) le envian
//! ordenes. Los resultados vuelven por un canal, que es como la aplicacion
//! recibe los trozos de voz mientras el autor esta hablando.

use tauri::plugin::Builder;

// El estado del plugin solo se guarda en Android: en el escritorio no hay
// microfono que escuchar desde la aplicacion.
#[cfg(target_os = "android")]
use tauri::Manager;

/// El nombre del plugin.
pub const PLUGIN_NAME: &str = "speech";

/// El paquete donde esta la clase de Kotlin.
#[cfg(target_os = "android")]
const PLUGIN_IDENTIFIER: &str = "com.aetheria.editor";

/// La clase de Kotlin que pone el microfono.
#[cfg(target_os = "android")]
const PLUGIN_CLASS: &str = "SpeechPlugin";

/// El puente con el plugin de Android.
///
/// Solo existe en Android: en el escritorio no hay microfono que escuchar
/// desde la aplicacion.
#[cfg(target_os = "android")]
pub struct AndroidSpeech {
    /// Con este manejador se le mandan las ordenes al plugin de Kotlin.
    pub handle: tauri::plugin::PluginHandle<tauri::Wry>,
}

/// Registra el plugin de voz.
///
/// En el escritorio el plugin se registra vacio: los comandos avisan de que
/// aqui no hay soporte, en vez de fallar en silencio.
pub fn init() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    let builder = Builder::<tauri::Wry>::new(PLUGIN_NAME);

    #[cfg(target_os = "android")]
    let builder = builder.setup(|app, api| {
        let handle = api.register_android_plugin(PLUGIN_IDENTIFIER, PLUGIN_CLASS)?;
        app.manage(AndroidSpeech { handle });
        Ok(())
    });

    builder.build()
}
