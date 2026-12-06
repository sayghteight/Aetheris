//! Diccionario personal del corrector ortografico.

use super::*;

/// Lista las palabras del diccionario personal de la novela.
#[tauri::command]
pub fn get_personal_dictionary(
    state: State<'_, AppState>,
) -> Result<Vec<PersonalDictionaryWord>, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    get_personal_dictionary_impl(conn)
}

/// Anade una palabra al diccionario personal de la novela.
///
/// La palabra se guarda tal cual, pero la busqueda no distingue mayusculas:
/// "Aelthirion" y "aelthirion" son la misma entrada.
#[tauri::command]
pub fn add_personal_dictionary_word(
    state: State<'_, AppState>,
    word: String,
    language: Option<String>,
) -> Result<(), String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    let language = language.unwrap_or_else(|| "es".to_string());
    add_personal_dictionary_word_impl(conn, &word, &language)
}

/// Elimina una palabra del diccionario personal de la novela.
#[tauri::command]
pub fn remove_personal_dictionary_word(
    state: State<'_, AppState>,
    word: String,
) -> Result<(), String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    remove_personal_dictionary_word_impl(conn, &word)
}

pub fn get_personal_dictionary_impl(
    conn: &Connection,
) -> Result<Vec<PersonalDictionaryWord>, String> {
    let mut stmt = conn
        .prepare("SELECT word, language, created_at FROM personal_dictionary ORDER BY word;")
        .map_err(|e| e.to_string())?;

    let words = stmt
        .query_map([], |row| {
            Ok(PersonalDictionaryWord {
                word: row.get(0)?,
                language: row.get(1)?,
                created_at: row.get(2)?,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|row| row.ok())
        .collect();

    Ok(words)
}

pub fn add_personal_dictionary_word_impl(
    conn: &Connection,
    word: &str,
    language: &str,
) -> Result<(), String> {
    let clean = word.trim();
    if clean.is_empty() {
        return Err("La palabra no puede estar vacia".to_string());
    }

    conn.execute(
        "INSERT INTO personal_dictionary (word, language) VALUES (?1, ?2)
         ON CONFLICT(word) DO UPDATE SET word = excluded.word;",
        (clean, language),
    )
    .map_err(|e| format!("Error guardando la palabra: {}", e))?;

    Ok(())
}

pub fn remove_personal_dictionary_word_impl(conn: &Connection, word: &str) -> Result<(), String> {
    conn.execute("DELETE FROM personal_dictionary WHERE word = ?1;", [word.trim()])
        .map_err(|e| format!("Error eliminando la palabra: {}", e))?;

    Ok(())
}
