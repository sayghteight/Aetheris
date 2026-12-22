//! Copias de seguridad y snapshots del proyecto abierto.

use super::*;

// `backup` aqui es el modulo de copias de seguridad de la aplicacion,
// no el submodulo de comandos que se llama igual.
use crate::backup;

/// Actualiza el backup principal si la base de datos ha cambiado.
///
/// Devuelve `true` cuando se ha escrito una copia nueva. La comparacion usa
/// `total_changes` de la conexion: cuenta las filas insertadas, modificadas
/// o borradas desde que se abrio el proyecto, asi que basta con compararlo
/// con el valor del ultimo backup para saber si hay cambios pendientes.
pub fn flush_pending_backup(state: &AppState) -> Result<bool, String> {
    let ctx = {
        let guard = state.project.lock().map_err(|_| "Error bloqueando estado")?;
        match guard.clone() {
            Some(ctx) => ctx,
            None => return Ok(false),
        }
    };

    let changes = {
        let guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
        match guard.as_ref() {
            Some(conn) => conn.total_changes(),
            None => return Ok(false),
        }
    };

    if changes == ctx.last_backed_up_changes {
        return Ok(false);
    }

    {
        let guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
        let conn = guard.as_ref().ok_or("No hay proyecto abierto")?;
        backup::update_main_backup(conn, &ctx)?;
        let new_changes = conn.total_changes();

        // El guardia de `db` se suelta antes de pedir `project`: los dos mutexes
        // nunca se toman a la vez, asi que no puede haber interbloqueo.
        let mut project = state.project.lock().map_err(|_| "Error bloqueando estado")?;
        if let Some(current) = project.as_mut() {
            current.last_backed_up_changes = new_changes;
        }
    }

    // Y el archivo compartido de la saga, si la novela abierta es de una saga:
    // guarda el universo, la linea temporal y los calendarios, y sin su copia
    // un fallo en el disco se llevaria por delante el mundo entero de la saga.
    flush_saga_backup(state)?;

    Ok(true)
}

/// Escribe la copia de seguridad del archivo compartido de la saga.
///
/// Devuelve `true` cuando se ha escrito una copia nueva.
fn flush_saga_backup(state: &AppState) -> Result<bool, String> {
    let mut saga_guard = state.saga.lock().map_err(|_| "Error bloqueando estado")?;
    let Some(saga) = saga_guard.as_mut() else {
        return Ok(false);
    };

    let changes = saga.conn.total_changes();
    if changes == saga.backup.last_backed_up_changes {
        return Ok(false);
    }

    backup::update_main_backup(&saga.conn, &saga.backup)?;
    saga.backup.last_backed_up_changes = saga.conn.total_changes();

    Ok(true)
}

/// Crea un snapshot manual del estado actual del proyecto.
#[tauri::command]
pub fn create_snapshot(state: State<'_, AppState>) -> Result<SnapshotInfo, String> {
    let ctx = {
        let guard = state.project.lock().map_err(|_| "Error bloqueando estado")?;
        guard
            .clone()
            .ok_or("No hay proyecto abierto".to_string())?
    };

    let (info, changes) = {
        let guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
        let conn = guard.as_ref().ok_or("No hay proyecto abierto")?;
        let info = backup::create_snapshot(conn, &ctx)?;
        (info, conn.total_changes())
    };

    // El estado actual ya esta guardado en el snapshot: se da por respaldado.
    {
        let mut project = state.project.lock().map_err(|_| "Error bloqueando estado")?;
        if let Some(current) = project.as_mut() {
            current.last_backed_up_changes = changes;
        }
    }

    Ok(info)
}

/// Lista los snapshots manuales del proyecto abierto.
#[tauri::command]
pub fn list_snapshots(state: State<'_, AppState>) -> Result<Vec<SnapshotInfo>, String> {
    let ctx = {
        let guard = state.project.lock().map_err(|_| "Error bloqueando estado")?;
        guard
            .clone()
            .ok_or("No hay proyecto abierto".to_string())?
    };

    backup::list_snapshots(&ctx)
}

/// Estado del sistema de copias de seguridad del proyecto abierto.
#[tauri::command]
pub fn get_backup_status(state: State<'_, AppState>) -> Result<BackupStatus, String> {
    let ctx = {
        let guard = state.project.lock().map_err(|_| "Error bloqueando estado")?;
        guard
            .clone()
            .ok_or("No hay proyecto abierto".to_string())?
    };

    backup::backup_status(&ctx)
}

/// Restaura un snapshot sobre el proyecto abierto.
///
/// Antes de sobrescribir el proyecto se crea un snapshot del estado actual,
/// para que el usuario pueda volver atras si se arrepiente de la
/// restauracion.
#[tauri::command]
pub fn restore_snapshot(
    state: State<'_, AppState>,
    snapshot_id: String,
) -> Result<ProjectMetadata, String> {
    restore_snapshot_impl(&state, &snapshot_id)
}

/// Logica de la restauracion, separada del comando para poder probarla.
pub fn restore_snapshot_impl(
    state: &AppState,
    snapshot_id: &str,
) -> Result<ProjectMetadata, String> {
    let ctx = {
        let guard = state.project.lock().map_err(|_| "Error bloqueando estado")?;
        guard
            .clone()
            .ok_or("No hay proyecto abierto".to_string())?
    };

    let source = backup::snapshot_file(&ctx, snapshot_id)?;
    // El snapshot debe ser una base de datos valida antes de tocar nada.
    backup::validate_database(&source)?;

    // Punto de retorno: el estado actual se guarda como snapshot.
    {
        let guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
        let conn = guard.as_ref().ok_or("No hay proyecto abierto")?;
        backup::create_snapshot(conn, &ctx)?;
    }

    // Se cierra la conexion para poder sustituir el archivo del proyecto.
    {
        let mut guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
        *guard = None;
    }

    backup::replace_atomically(&source, &ctx.project_path)?;

    let conn = Connection::open(&ctx.project_path)
        .map_err(|e| format!("Error abriendo el proyecto restaurado: {}", e))?;
    initialize_database(&conn)
        .map_err(|e| format!("Error actualizando estructura de datos: {}", e))?;
    let meta = read_project_metadata(&conn)?;

    {
        let mut guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
        *guard = Some(conn);
    }

    // El backup principal pasa a reflejar el estado restaurado.
    {
        let mut project = state.project.lock().map_err(|_| "Error bloqueando estado")?;
        if let Some(current) = project.as_mut() {
            current.last_backed_up_changes = u64::MAX;
        }
    }
    let _ = flush_pending_backup(state);

    Ok(meta)
}
