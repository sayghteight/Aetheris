use std::sync::{Mutex, MutexGuard};
use std::path::PathBuf;

use rusqlite::Connection;

use crate::backup::ProjectContext;

/// La base de datos compartida de una saga.
///
/// Cuando la novela abierta pertenece a una saga, su universo no esta en su
/// propio archivo: esta aqui, en el archivo compartido de la saga, y todas las
/// novelas de la saga ven el mismo. Por eso las apariciones de las escenas
/// —que viven en la novela— apuntan por identificador a entidades que estan en
/// el otro archivo.
pub struct SagaContext {
    /// Carpeta donde vive la saga.
    pub saga_path: PathBuf,
    /// Conexion al archivo compartido de la saga.
    pub conn: Connection,
    /// Contexto de las copias de seguridad del archivo compartido.
    ///
    /// El archivo de la saga guarda el universo, la linea temporal y los
    /// calendarios: es el mundo entero de la saga, asi que necesita su propia
    /// copia igual que la novela. Su identificador es el de la saga, asi que la
    /// carpeta de copias no se mezcla con las de las novelas.
    pub backup: ProjectContext,
}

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
    /// La saga a la que pertenece la novela abierta, si es que pertenece a
    /// alguna.
    ///
    /// Regla de bloqueo: se toma siempre despues de `db` y antes que
    /// `project`. El hilo que respalda los backups toma `project` y lo suelta
    /// antes de tomar `db`, asi que nunca hay dos mutexes Cogidos a la vez en
    /// orden distinto.
    pub saga: Mutex<Option<SagaContext>>,
}

impl AppState {
    pub fn new() -> Self {
        Self {
            db: Mutex::new(None),
            project: Mutex::new(None),
            saga: Mutex::new(None),
        }
    }

    /// Las dos conexiones de lo que esta abierto.
    ///
    /// La primera es la de la novela y la segunda la de su universo. Cuando la
    /// novela no pertenece a una saga, las dos son la misma: su universo esta
    /// en su propio archivo.
    ///
    /// Los dos mutexes se cogen siempre en el mismo orden (`db` y luego
    /// `saga`), de modo que dos hilos que los necesiten no pueden quedarse
    /// esperando el uno al otro.
    pub fn conexiones(
        &self,
    ) -> Result<
        (
            MutexGuard<'_, Option<Connection>>,
            MutexGuard<'_, Option<SagaContext>>,
        ),
        String,
    > {
        let db = self.db.lock().map_err(|_| "Error bloqueando estado")?;
        let saga = self.saga.lock().map_err(|_| "Error bloqueando estado")?;
        Ok((db, saga))
    }
}
