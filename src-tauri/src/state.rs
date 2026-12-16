use std::sync::Mutex;

use rusqlite::Connection;

use crate::backup::ProjectContext;

pub struct AppState {
    /// Base de datos del proyecto abierto.
    ///
    /// El mutex es deliberadamente bloqueante (`std::sync::Mutex`): todos los
    /// comandos que lo toman son sincronos, asi que nunca se espera dentro del
    /// runtime de Tokio. Convertir uno de esos comandos a `async` dejaria el
    /// mutex bloqueado dentro del runtime y congelaria toda la aplicacion
    /// (un `std::sync::Mutex` bloqueado agota los hilos del executor), y
    /// habria que migrar a `tokio::sync::Mutex` o mover el trabajo a
    /// `spawn_blocking`.
    pub db: Mutex<Option<Connection>>,
    /// Datos del proyecto abierto: identifican su carpeta de backups y
    /// permiten saber si hay cambios sin respaldar.
    ///
    /// Regla de bloqueo: cuando haga falta tomar ambos mutexes, se toma
    /// siempre `db` antes que `project`, nunca al reves. Asi no puede
    /// producircse un interbloqueo.
    ///
    /// El mutex es bloqueante por el mismo motivo que `db`: todos los comandos
    /// que lo toman son sincronos.
    pub project: Mutex<Option<ProjectContext>>,
}

impl AppState {
    pub fn new() -> Self {
        Self {
            db: Mutex::new(None),
            project: Mutex::new(None),
        }
    }
}
