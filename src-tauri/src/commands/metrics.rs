//! Metricas de escritura de la novela.
//!
//! El backend guarda un registro por dia con lo que se ha escrito: palabras
//! nuevas netas, sesiones de escritura, minutos estimados y escenas tocadas.
//! El registro se alimenta del guardado de las escenas, de modo que cuentan
//! igual el autoguardado, el atajo de guardar y la restauracion de una
//! revision.

use super::*;
use chrono::{DateTime, Duration, Local, NaiveDate};

/// Minutos sin escribir que cierran una sesion de escritura.
const SESSION_GAP_MINUTES: i64 = 30;

/// Minutos que se suman como maximo por cada intervalo entre guardados.
const MAX_MINUTES_PER_INTERVAL: i64 = 30;

/// Dias que se devuelven para el calendario (mas de un ano).
const CALENDAR_DAYS: i64 = 400;

/// Cuenta palabras de un texto normalizado.
pub fn count_words(text: &str) -> i64 {
    text.split_whitespace().count() as i64
}

/// Fecha local de hoy.
fn today() -> NaiveDate {
    Local::now().date_naive()
}

/// Fecha local en formato `YYYY-MM-DD`.
fn day_key(date: NaiveDate) -> String {
    date.format("%Y-%m-%d").to_string()
}

/// Convierte una fecha ISO en la fecha local del escritor.
fn local_day_from_iso(value: &str) -> Option<NaiveDate> {
    DateTime::parse_from_rfc3339(value)
        .ok()
        .map(|dt| dt.with_timezone(&Local).date_naive())
}

/// Dias entre dos fechas en formato `YYYY-MM-DD`.
fn days_between(day: &str, other: &str) -> Option<i64> {
    let from = NaiveDate::parse_from_str(day, "%Y-%m-%d").ok()?;
    let to = NaiveDate::parse_from_str(other, "%Y-%m-%d").ok()?;
    Some((to - from).num_days())
}

/// Total de palabras del manuscrito, recounting todas las escenas.
///
/// Solo se rehace la cuenta cuando hace falta (al abrir el proyecto, tras una
/// importacion o al borrar una escena): mientras se escribe, el total se
/// mantiene de forma incremental.
pub fn compute_total_words(conn: &Connection) -> Result<i64, String> {
    let mut stmt = conn
        .prepare("SELECT COALESCE(plain_text, '') FROM scene_contents;")
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?;

    let mut total = 0;
    for row in rows {
        let text = row.map_err(|e| e.to_string())?;
        total += count_words(&text);
    }

    Ok(total)
}

/// Crea la fila de estadisticas del proyecto si todavia no existe.
///
/// El total se cuenta ANTES de escribir el texto nuevo: si se contasse
/// despues, las palabras del guardado que se esta registrando se sumarian dos
/// veces (una dentro del total y otra como diferencia).
pub fn ensure_project_stats(conn: &Connection) -> Result<(), String> {
    let exists: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM project_stats WHERE id = 'default';",
            [],
            |row| row.get(0),
        )
        .unwrap_or(0);

    if exists > 0 {
        return Ok(());
    }

    let total = compute_total_words(conn)?;
    conn.execute(
        "INSERT INTO project_stats (id, total_words, total_sessions, revisions_backfilled, updated_at)
         VALUES ('default', ?1, 0, 0, CURRENT_TIMESTAMP);",
        [total],
    )
    .map_err(|e| format!("Error creando las estadisticas del proyecto: {}", e))?;

    Ok(())
}

/// Vuelve a contar las palabras del manuscrito y las guarda como total.
///
/// Se llama cuando el manuscrito cambia por una via que no es escribir:
/// importar, fusionar, dividir o borrar escenas.
pub fn recalculate_total_words(conn: &Connection) -> Result<i64, String> {
    ensure_project_stats(conn)?;

    let total = compute_total_words(conn)?;
    conn.execute(
        "UPDATE project_stats SET total_words = ?1, updated_at = CURRENT_TIMESTAMP WHERE id = 'default';",
        [total],
    )
    .map_err(|e| format!("Error actualizando el total de palabras: {}", e))?;

    Ok(total)
}

/// Capitulo al que pertenece una escena: el ancestro mas cercano de tipo
/// capitulo (una escena puede colgar de un capitulo o de una carpeta).
fn chapter_of(conn: &Connection, node_id: &str) -> Option<String> {
    let mut current = node_id.to_string();

    for _ in 0..16 {
        let parent: Option<String> = conn
            .query_row(
                "SELECT parent_id FROM manuscript_nodes WHERE id = ?1 LIMIT 1;",
                [&current],
                |row| row.get(0),
            )
            .unwrap_or(None);

        let parent = match parent {
            Some(parent) => parent,
            None => return None,
        };

        let is_chapter: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM manuscript_nodes WHERE id = ?1 AND type = 'chapter';",
                [&parent],
                |row| row.get(0),
            )
            .unwrap_or(0);

        if is_chapter > 0 {
            return Some(parent);
        }

        current = parent;
    }

    None
}

/// Registra la actividad de escritura de una escena.
///
/// `delta_words` es la diferencia de palabras de la escena respecto a su
/// estado anterior: positivo si se ha escrito, negativo si se ha borrado.
pub fn record_writing_activity(
    conn: &Connection,
    node_id: &str,
    delta_words: i64,
) -> Result<(), String> {
    ensure_project_stats(conn)?;

    let now = Local::now();
    let day = day_key(now.date_naive());

    let (total_words, last_write_at): (i64, Option<String>) = conn
        .query_row(
            "SELECT total_words, last_write_at FROM project_stats WHERE id = 'default' LIMIT 1;",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .map_err(|e| format!("Error leyendo las estadisticas: {}", e))?;

    // Una sesion se cierra cuando pasa media hora sin escribir. Los minutos
    // entre guardados se cuentan como tiempo de escritura, con un tope por
    // intervalo para que una pausa larga no influe el total.
    let mut new_session = true;
    let mut active_minutes = 0i64;

    if let Some(last) = last_write_at
        .as_deref()
        .and_then(|value| DateTime::parse_from_rfc3339(value).ok())
    {
        let gap = now.signed_duration_since(last.with_timezone(&Local));
        if gap.num_minutes() <= SESSION_GAP_MINUTES {
            new_session = false;
            active_minutes = gap.num_minutes().max(0).min(MAX_MINUTES_PER_INTERVAL);
        }
    }

    let new_total = (total_words + delta_words).max(0);
    let sessions_added = if new_session { 1 } else { 0 };

    conn.execute(
        "UPDATE project_stats
         SET total_words = ?1,
             last_write_at = ?2,
             total_sessions = total_sessions + ?3,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = 'default';",
        rusqlite::params![new_total, now.to_rfc3339(), sessions_added],
    )
    .map_err(|e| format!("Error actualizando las estadisticas: {}", e))?;

    // Que escenas se tocaron ese dia y en que capitulo estaban.
    let chapter_id = chapter_of(conn, node_id);
    conn.execute(
        "INSERT INTO daily_scene_writes (day, node_id, chapter_id, words_added)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(day, node_id) DO UPDATE SET
            words_added = words_added + excluded.words_added;",
        rusqlite::params![day, node_id, chapter_id, delta_words],
    )
    .map_err(|e| format!("Error registrando la escena del dia: {}", e))?;

    let scenes_touched: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM daily_scene_writes WHERE day = ?1;",
            [&day],
            |row| row.get(0),
        )
        .unwrap_or(0);

    conn.execute(
        "INSERT INTO daily_writing_stats (day, words_added, total_words, sessions, active_minutes, scenes_touched, is_estimated)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0)
         ON CONFLICT(day) DO UPDATE SET
            words_added = words_added + excluded.words_added,
            total_words = excluded.total_words,
            sessions = sessions + excluded.sessions,
            active_minutes = active_minutes + excluded.active_minutes,
            scenes_touched = excluded.scenes_touched,
            updated_at = CURRENT_TIMESTAMP;",
        rusqlite::params![
            day,
            delta_words,
            new_total,
            sessions_added,
            active_minutes,
            scenes_touched
        ],
    )
    .map_err(|e| format!("Error guardando las metricas del dia: {}", e))?;

    Ok(())
}

/// Deduce el historico de los dias anteriores a partir de las revisiones.
///
/// Cada revision guarda una copia del texto con su numero de palabras: la
/// diferencia entre dos revisiones consecutivas de la misma escena es lo que
/// se escribio entre una y otra, y se atribuye al dia de la revision mas
/// reciente.
///
/// Los dias que ya tienen actividad real no se tocan: lo que se sabe de
/// primera mano tiene prioridad sobre lo estimado.
fn backfill_from_revisions(conn: &Connection) -> Result<usize, String> {
    let revisions: Vec<(String, i64, Option<String>)> = {
        let mut stmt = conn
            .prepare(
                "SELECT node_id, word_count, created_at FROM scene_revisions
                 ORDER BY node_id ASC, revision_number ASC;",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, i64>(1)?,
                    row.get::<_, Option<String>>(2)?,
                ))
            })
            .map_err(|e| e.to_string())?;

        let mut result = Vec::new();
        for row in rows {
            result.push(row.map_err(|e| e.to_string())?);
        }
        result
    };

    // Diferencia entre revisions consecutivas de la misma escena.
    let mut per_scene: Vec<(String, Vec<(i64, String)>)> = Vec::new();
    for (node_id, words, created_at) in revisions {
        let day = match created_at.as_deref().and_then(local_day_from_iso) {
            Some(day) => day_key(day),
            None => continue,
        };

        match per_scene.iter_mut().find(|(id, _)| id == &node_id) {
            Some(entry) => entry.1.push((words, day)),
            None => per_scene.push((node_id, vec![(words, day)])),
        }
    }

    // Cada diferencia es un (dia, escena, palabras) que se atribuye al dia de
    // la revision mas reciente.
    let mut writes: Vec<(String, String, i64)> = Vec::new();
    for (node_id, history) in per_scene {
        for pair in history.windows(2) {
            let delta = pair[1].0 - pair[0].0;
            if delta == 0 {
                continue;
            }
            writes.push((pair[1].1.clone(), node_id.clone(), delta));
        }
    }

    // Se agrupa por dia para crear la fila del historico.
    let mut days: Vec<(String, i64, Vec<String>)> = Vec::new();
    for (day, node_id, delta) in writes {
        match days.iter_mut().find(|(key, _, _)| key == &day) {
            Some(entry) => {
                entry.1 += delta;
                if !entry.2.contains(&node_id) {
                    entry.2.push(node_id);
                }
            }
            None => days.push((day, delta, vec![node_id])),
        }
    }

    let mut inserted = 0;
    for (day, words, scenes) in days {
        let exists: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM daily_writing_stats WHERE day = ?1;",
                [&day],
                |row| row.get(0),
            )
            .unwrap_or(0);

        if exists > 0 {
            continue;
        }

        conn.execute(
            "INSERT INTO daily_writing_stats (day, words_added, total_words, sessions, active_minutes, scenes_touched, is_estimated)
             VALUES (?1, ?2, 0, 1, 0, ?3, 1);",
            rusqlite::params![day, words, scenes.len() as i64],
        )
        .map_err(|e| format!("Error guardando el historico estimado: {}", e))?;

        for node_id in scenes {
            let chapter_id = chapter_of(conn, &node_id);
            conn.execute(
                "INSERT INTO daily_scene_writes (day, node_id, chapter_id, words_added)
                 VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(day, node_id) DO UPDATE SET
                    words_added = words_added + excluded.words_added;",
                rusqlite::params![day, node_id, chapter_id, words],
            )
            .map_err(|e| format!("Error guardando la escena del dia: {}", e))?;
        }

        inserted += 1;
    }

    Ok(inserted)
}

/// Prepara las estadisticas al abrir un proyecto: crea la fila de totales y
/// rellena el historico que se puede deducir de las revisiones.
pub fn ensure_stats_initialized(conn: &Connection) -> Result<(), String> {
    ensure_project_stats(conn)?;

    let backfilled: i64 = conn
        .query_row(
            "SELECT revisions_backfilled FROM project_stats WHERE id = 'default' LIMIT 1;",
            [],
            |row| row.get(0),
        )
        .unwrap_or(0);

    if backfilled == 0 {
        let _ = backfill_from_revisions(conn)?;

        let _ = conn.execute(
            "UPDATE project_stats SET revisions_backfilled = 1, updated_at = CURRENT_TIMESTAMP WHERE id = 'default';",
            [],
        );
    }

    Ok(())
}

/// Fija el objetivo diario de palabras de la novela.
#[tauri::command]
pub fn set_daily_goal(state: State<'_, AppState>, goal: i64) -> Result<i64, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    set_daily_goal_impl(conn, goal)
}

/// Lógica del objetivo diario, separada del comando para poder probarla.
pub fn set_daily_goal_impl(conn: &Connection, goal: i64) -> Result<i64, String> {
    let goal = goal.clamp(0, 100_000);

    conn.execute(
        "UPDATE project_settings SET daily_word_goal = ?1, updated_at = CURRENT_TIMESTAMP WHERE id = 'default';",
        [goal],
    )
    .map_err(|e| format!("Error guardando el objetivo diario: {}", e))?;

    Ok(goal)
}

/// La meta diaria y lo escrito hoy, para la barra del pie.
///
/// Es una version ligera de `get_writing_metrics`: solo lee el objetivo y la
/// fila de hoy, sin recountar el manuscrito entero, asi que la barra del pie
/// puede refrescarse a menudo sin cargar la base de datos.
#[tauri::command]
pub fn get_daily_goal_progress(state: State<'_, AppState>) -> Result<DailyGoalProgress, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    get_daily_goal_progress_impl(conn)
}

/// Logica de la meta diaria, separada del comando para poder probarla.
pub fn get_daily_goal_progress_impl(conn: &Connection) -> Result<DailyGoalProgress, String> {
    let daily_goal: i64 = conn
        .query_row(
            "SELECT daily_word_goal FROM project_settings WHERE id = 'default' LIMIT 1;",
            [],
            |row| row.get(0),
        )
        .unwrap_or(1000);

    let today_key = day_key(today());
    let words_today: i64 = conn
        .query_row(
            "SELECT words_added FROM daily_writing_stats WHERE day = ?1 LIMIT 1;",
            [&today_key],
            |row| row.get(0),
        )
        .unwrap_or(0);

    Ok(DailyGoalProgress {
        daily_goal,
        words_today,
        goal_progress: if daily_goal > 0 {
            words_today as f64 / daily_goal as f64
        } else {
            0.0
        },
    })
}

/// Todo lo que muestra la seccion de metricas de la novela.
#[tauri::command]
pub fn get_writing_metrics(state: State<'_, AppState>) -> Result<WritingMetrics, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    get_writing_metrics_impl(conn)
}

/// Logica de las metricas, separada del comando para poder probarla.
pub fn get_writing_metrics_impl(conn: &Connection) -> Result<WritingMetrics, String> {
    ensure_stats_initialized(conn)?;

    let mut metrics = WritingMetrics::default();

    let (total_words, _live_sessions): (i64, i64) = conn
        .query_row(
            "SELECT total_words, total_sessions FROM project_stats WHERE id = 'default' LIMIT 1;",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap_or((0, 0));

    metrics.total_words = total_words;

    metrics.daily_goal = conn
        .query_row(
            "SELECT daily_word_goal FROM project_settings WHERE id = 'default' LIMIT 1;",
            [],
            |row| row.get(0),
        )
        .unwrap_or(1000);

    // Historico diario.
    let from = day_key(today() - Duration::days(CALENDAR_DAYS));
    {
        let mut stmt = conn
            .prepare(
                "SELECT day, words_added, total_words, sessions, active_minutes, scenes_touched, is_estimated
                 FROM daily_writing_stats WHERE day >= ?1 ORDER BY day ASC;",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([&from], |row| {
                Ok(DailyStat {
                    day: row.get(0)?,
                    words_added: row.get(1)?,
                    total_words: row.get(2)?,
                    sessions: row.get(3)?,
                    active_minutes: row.get(4)?,
                    scenes_touched: row.get(5)?,
                    is_estimated: row.get::<_, i64>(6)? != 0,
                })
            })
            .map_err(|e| e.to_string())?;

        for row in rows {
            metrics.days.push(row.map_err(|e| e.to_string())?);
        }
    }

    let today_key = day_key(today());
    let mut words_7d = 0i64;
    let mut words_14d = 0i64;
    let mut words_30d = 0i64;
    let mut total_minutes = 0i64;
    let mut total_sessions = 0i64;
    let mut days_written = 0i64;
    let mut positive_sum = 0i64;
    let mut active_days: Vec<String> = Vec::new();

    for day in &metrics.days {
        total_minutes += day.active_minutes;
        total_sessions += day.sessions;

        if day.scenes_touched > 0 {
            days_written += 1;
            active_days.push(day.day.clone());
        }

        if day.words_added > 0 {
            positive_sum += day.words_added;
        }

        if day.is_estimated {
            metrics.has_estimated_history = true;
        }

        if day.day == today_key {
            metrics.words_today = day.words_added;
        }

        // Las ventanas cuentan los ultimos 7, 14 y 30 dias, hoy incluido.
        if let Some(age) = days_between(&day.day, &today_key) {
            if age >= 0 && age < 7 {
                words_7d += day.words_added;
            }
            if age >= 0 && age < 14 {
                words_14d += day.words_added;
            }
            if age >= 0 && age < 30 {
                words_30d += day.words_added;
            }
        }
    }

    metrics.words_7d = words_7d;
    metrics.words_14d = words_14d;
    metrics.words_30d = words_30d;
    metrics.total_minutes = total_minutes;
    // Las sesiones se cuentan desde el historico diario: es la misma fuente que
    // pinta el calendario.
    metrics.total_sessions = total_sessions;
    metrics.days_written = days_written;
    metrics.average_per_day = if days_written > 0 {
        positive_sum as f64 / days_written as f64
    } else {
        0.0
    };
    metrics.goal_progress = if metrics.daily_goal > 0 {
        metrics.words_today as f64 / metrics.daily_goal as f64
    } else {
        0.0
    };

    // Racha actual: dias seguidos escribiendo hasta hoy. Si hoy todavia no has
    // escrito, la racha se cuenta desde ayer para que no se pierda a lo largo
    // del dia.
    let mut current_streak = 0i64;
    let mut cursor = today();
    if !active_days.contains(&today_key) {
        cursor -= Duration::days(1);
    }
    loop {
        let key = day_key(cursor);
        if active_days.contains(&key) {
            current_streak += 1;
            cursor -= Duration::days(1);
        } else {
            break;
        }
    }
    metrics.current_streak = current_streak;

    // Mejor racha.
    let mut best_streak = 0i64;
    let mut run = 0i64;
    let mut previous: Option<NaiveDate> = None;
    for day in &metrics.days {
        if day.scenes_touched == 0 {
            continue;
        }

        let date = NaiveDate::parse_from_str(&day.day, "%Y-%m-%d").ok();
        match (previous, date) {
            (Some(prev), Some(current)) if (current - prev).num_days() == 1 => run += 1,
            _ => run = 1,
        }

        best_streak = best_streak.max(run);
        previous = date;
    }
    metrics.best_streak = best_streak;

    // Estructura del manuscrito.
    let nodes: Vec<(String, Option<String>, String, String)> = {
        let mut stmt = conn
            .prepare("SELECT id, parent_id, title, type FROM manuscript_nodes;")
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                ))
            })
            .map_err(|e| e.to_string())?;

        let mut result = Vec::new();
        for row in rows {
            result.push(row.map_err(|e| e.to_string())?);
        }
        result
    };

    let scene_words: Vec<(String, i64)> = {
        let mut stmt = conn
            .prepare("SELECT node_id, COALESCE(plain_text, '') FROM scene_contents;")
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })
            .map_err(|e| e.to_string())?;

        let mut result = Vec::new();
        for row in rows {
            let (node_id, text) = row.map_err(|e| e.to_string())?;
            result.push((node_id, count_words(&text)));
        }
        result
    };

    // Palabras escritas por capitulo en los ultimos 30 dias.
    let recent_by_chapter: Vec<(Option<String>, i64)> = {
        let from_30 = day_key(today() - Duration::days(30));
        let mut stmt = conn
            .prepare(
                "SELECT chapter_id, SUM(words_added) FROM daily_scene_writes
                 WHERE day >= ?1 GROUP BY chapter_id;",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([&from_30], |row| {
                Ok((row.get::<_, Option<String>>(0)?, row.get::<_, Option<i64>>(1)?.unwrap_or(0)))
            })
            .map_err(|e| e.to_string())?;

        let mut result = Vec::new();
        for row in rows {
            result.push(row.map_err(|e| e.to_string())?);
        }
        result
    };

    let mut chapters: Vec<ChapterStat> = Vec::new();
    let mut top_scenes: Vec<SceneStat> = Vec::new();

    for (id, parent_id, title, node_type) in &nodes {
        if node_type == "chapter" {
            chapters.push(ChapterStat {
                id: id.clone(),
                title: title.clone(),
                words: 0,
                scenes: 0,
                words_last_30d: recent_by_chapter
                    .iter()
                    .find(|(chapter, _)| chapter.as_deref() == Some(id.as_str()))
                    .map(|(_, words)| *words)
                    .unwrap_or(0),
            });
            metrics.total_chapters += 1;
        }

        if node_type == "scene" {
            metrics.total_scenes += 1;
        }

        let _ = parent_id;
    }

    // Cada escena se suma al capitulo al que pertenece.
    for (node_id, words) in &scene_words {
        let node = nodes.iter().find(|(id, _, _, _)| id == node_id);
        let (title, chapter_id) = match node {
            Some((_, _, title, _)) => (title.clone(), chapter_of(conn, node_id)),
            None => (String::new(), None),
        };

        let chapter_title = chapter_id.as_ref().and_then(|id| {
            nodes
                .iter()
                .find(|(node_id, _, _, _)| node_id == id)
                .map(|(_, _, title, _)| title.clone())
        });

        if let Some(chapter) = chapter_id.as_ref() {
            if let Some(entry) = chapters.iter_mut().find(|entry| &entry.id == chapter) {
                entry.words += words;
                entry.scenes += 1;
            }
        }

        top_scenes.push(SceneStat {
            id: node_id.clone(),
            title,
            words: *words,
            chapter_title,
        });
    }

    top_scenes.sort_by(|a, b| b.words.cmp(&a.words));
    top_scenes.truncate(8);

    metrics.chapters = chapters;
    metrics.top_scenes = top_scenes;

    Ok(metrics)
}
