//! Eventos de la linea de tiempo y calendarios personalizados.

use super::*;

#[tauri::command]
pub fn get_timeline_events(state: State<'_, AppState>) -> Result<Vec<TimelineEvent>, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // La linea temporal y los calendarios son de la saga: todas sus novelas
    // los comparten.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    let mut stmt = conn
        .prepare("SELECT id, scene_id, calendar_id, year, month, day, hour, minute, title, description FROM timeline_events ORDER BY year ASC, month ASC, day ASC, hour ASC, minute ASC;")
        .map_err(|e| e.to_string())?;

    let events = stmt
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
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    Ok(events)
}

#[tauri::command]
pub fn create_timeline_event(
    state: State<'_, AppState>,
    scene_id: Option<String>,
    calendar_id: Option<String>,
    year: i32,
    month: i32,
    day: i32,
    hour: i32,
    minute: i32,
    title: String,
    description: Option<String>,
) -> Result<TimelineEvent, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // La linea temporal y los calendarios son de la saga: todas sus novelas
    // los comparten.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    let id = Uuid::new_v4().to_string();

    conn.execute(
        "INSERT INTO timeline_events (id, scene_id, calendar_id, year, month, day, hour, minute, title, description) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10);",
        (&id, &scene_id, &calendar_id, &year, &month, &day, &hour, &minute, &title, &description),
    )
    .map_err(|e| format!("Error creando evento: {}", e))?;

    Ok(TimelineEvent {
        id,
        scene_id,
        calendar_id,
        year,
        month,
        day,
        hour,
        minute,
        title,
        description,
    })
}

#[tauri::command]
pub fn update_timeline_event(
    state: State<'_, AppState>,
    id: String,
    year: i32,
    month: i32,
    day: i32,
    hour: i32,
    minute: i32,
    title: String,
    description: Option<String>,
) -> Result<TimelineEvent, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // La linea temporal y los calendarios son de la saga: todas sus novelas
    // los comparten.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    conn.execute(
        "UPDATE timeline_events SET year = ?1, month = ?2, day = ?3, hour = ?4, minute = ?5, title = ?6, description = ?7 WHERE id = ?8;",
        (&year, &month, &day, &hour, &minute, &title, &description, &id),
    )
    .map_err(|e| format!("Error actualizando evento: {}", e))?;

    let mut stmt = conn
        .prepare("SELECT id, scene_id, calendar_id, year, month, day, hour, minute, title, description FROM timeline_events WHERE id = ?1;")
        .map_err(|e| e.to_string())?;

    let event = stmt
        .query_row([&id], |row| {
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
        .map_err(|e| format!("Evento no encontrado: {}", e))?;

    Ok(event)
}

#[tauri::command]
pub fn delete_timeline_event(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // La linea temporal y los calendarios son de la saga: todas sus novelas
    // los comparten.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    conn.execute("DELETE FROM timeline_events WHERE id = ?1;", [&id])
        .map_err(|e| format!("Error eliminando evento: {}", e))?;

    Ok(())
}

#[tauri::command]
pub fn get_calendars(state: State<'_, AppState>) -> Result<Vec<CustomCalendar>, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // La linea temporal y los calendarios son de la saga: todas sus novelas
    // los comparten.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    let mut stmt = conn
        .prepare("SELECT id, name, months_json, days_per_week, era_name FROM custom_calendars;")
        .map_err(|e| e.to_string())?;

    let calendars = stmt
        .query_map([], |row| {
            Ok(CustomCalendar {
                id: row.get(0)?,
                name: row.get(1)?,
                months_json: row.get(2)?,
                days_per_week: row.get(3)?,
                era_name: row.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    Ok(calendars)
}

#[tauri::command]
pub fn create_calendar(
    state: State<'_, AppState>,
    name: String,
    months_json: String,
    days_per_week: i32,
    era_name: Option<String>,
) -> Result<CustomCalendar, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // La linea temporal y los calendarios son de la saga: todas sus novelas
    // los comparten.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    let id = Uuid::new_v4().to_string();

    conn.execute(
        "INSERT INTO custom_calendars (id, name, months_json, days_per_week, era_name) VALUES (?1, ?2, ?3, ?4, ?5);",
        (&id, &name, &months_json, &days_per_week, &era_name),
    )
    .map_err(|e| format!("Error creando calendario: {}", e))?;

    Ok(CustomCalendar {
        id,
        name,
        months_json,
        days_per_week,
        era_name,
    })
}

#[tauri::command]
pub fn update_calendar(
    state: State<'_, AppState>,
    id: String,
    name: String,
    months_json: String,
    days_per_week: i32,
    era_name: Option<String>,
) -> Result<CustomCalendar, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // La linea temporal y los calendarios son de la saga: todas sus novelas
    // los comparten.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    conn.execute(
        "UPDATE custom_calendars SET name = ?1, months_json = ?2, days_per_week = ?3, era_name = ?4 WHERE id = ?5;",
        (&name, &months_json, &days_per_week, &era_name, &id),
    )
    .map_err(|e| format!("Error actualizando calendario: {}", e))?;

    Ok(CustomCalendar {
        id,
        name,
        months_json,
        days_per_week,
        era_name,
    })
}

#[tauri::command]
pub fn delete_calendar(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // La linea temporal y los calendarios son de la saga: todas sus novelas
    // los comparten.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    // Eliminar el calendario
    conn.execute("DELETE FROM custom_calendars WHERE id = ?1;", [&id])
        .map_err(|e| format!("Error eliminando calendario: {}", e))?;

    Ok(())
}
