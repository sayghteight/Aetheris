//! Metricas de escritura de la novela: el resumen y el historico por dia.

use serde::{Serialize, Deserialize};

/// Un dia del historico de escritura.
///
/// Los dias anteriores a la version que introdujo las metricas se pueden
/// deducir de las revisiones guardadas: en ese caso `is_estimated` es true y
/// el total de palabras de ese dia no se conoce.
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct DailyStat {
    /// Fecha local del escritor, en formato `YYYY-MM-DD`.
    pub day: String,
    /// Palabras nuevas netas de ese dia: negativo si se borro mas de lo que se
    /// escribio.
    pub words_added: i64,
    /// Total de palabras del manuscrito al terminar ese dia.
    pub total_words: i64,
    /// Sesiones de escritura de ese dia.
    pub sessions: i64,
    /// Minutos estimados escribiendo ese dia.
    pub active_minutes: i64,
    /// Escenas distintas en las que se escribio ese dia.
    pub scenes_touched: i64,
    /// El dia se dedujo de las revisiones, no de la actividad real.
    pub is_estimated: bool,
}

/// Palabras y actividad de un capitulo.
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ChapterStat {
    pub id: String,
    pub title: String,
    /// Palabras que tiene el capitulo ahora mismo.
    pub words: i64,
    /// Numero de escenas del capitulo.
    pub scenes: i64,
    /// Palabras escritas en el capitulo durante los ultimos 30 dias.
    pub words_last_30d: i64,
}

/// Una escena con su tamano y el capitulo al que pertenece.
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SceneStat {
    pub id: String,
    pub title: String,
    pub words: i64,
    pub chapter_title: Option<String>,
}

/// La meta diaria y lo escrito hoy.
///
/// Es lo que muestra la barra del pie de la aplicacion: las mismas cifras que
/// la seccion de metricas, pero sin el informe entero, que obliga a recountar
/// todas las escenas del manuscrito.
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct DailyGoalProgress {
    /// Objetivo diario de palabras.
    pub daily_goal: i64,
    /// Palabras escritas hoy.
    pub words_today: i64,
    /// Progreso del objetivo de hoy, de 0 a 1.
    pub goal_progress: f64,
}

/// Todo lo que muestra la seccion de metricas de la novela.
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct WritingMetrics {
    /// Palabras que tiene ahora mismo el manuscrito.
    pub total_words: i64,
    pub total_chapters: i64,
    pub total_scenes: i64,
    /// Palabras escritas hoy.
    pub words_today: i64,
    /// Palabras escritas en los ultimos 7 dias.
    pub words_7d: i64,
    /// Palabras escritas en los ultimos 14 dias.
    pub words_14d: i64,
    /// Palabras escritas en los ultimos 30 dias.
    pub words_30d: i64,
    /// Dias seguidos escribiendo.
    pub current_streak: i64,
    /// La mejor racha que has tenido.
    pub best_streak: i64,
    /// Dias en los que has escrito.
    pub days_written: i64,
    /// Media de palabras por dia de escritura.
    pub average_per_day: f64,
    /// Numero de sesiones de escritura.
    pub total_sessions: i64,
    /// Minutos estimados escribiendo.
    pub total_minutes: i64,
    /// Objetivo diario de palabras.
    pub daily_goal: i64,
    /// Progreso del objetivo de hoy, de 0 a 1.
    pub goal_progress: f64,
    /// Historico diario, del mas antiguo al mas reciente.
    pub days: Vec<DailyStat>,
    /// Capitulos con sus palabras.
    pub chapters: Vec<ChapterStat>,
    /// Las escenas mas largas del manuscrito.
    pub top_scenes: Vec<SceneStat>,
    /// Parte del historico se ha deducido de las revisiones.
    pub has_estimated_history: bool,
}
