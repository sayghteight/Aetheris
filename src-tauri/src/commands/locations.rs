//! Localizaciones que aparecen en cada escena.
//!
//! Es el hermano de `character_appearances`: cuando se guarda una escena, se
//! busca en su texto el nombre de cada lugar del universo y se anota en que
//! escenas aparece. La diferencia con los personajes es que aqui la coincidencia
//! distingue mayusculas: "La Ciudad" solo cuenta si esta escrito asi, porque en
//! minusculas ("la ciudad") seria cualquier frase.

use super::*;

/// Tipos de entrada del universo que cuentan como lugar.
const LOCATION_TYPES: [&str; 2] = ["location", "kingdom"];

/// Anota en que escenas aparece cada lugar del universo.
///
/// Se llama al guardar una escena: primero borra lo que se sabia de esa
/// escena y luego vuelve a mirar su texto.
pub fn update_location_tracking_for_scene(
    conn: &Connection,
    scene_id: &str,
    content: &str,
) -> Result<(), String> {
    let mut stmt = conn
        .prepare(&format!(
            "SELECT id, name FROM universe_entries WHERE entry_type IN ({})",
            LOCATION_TYPES
                .iter()
                .map(|t| format!("'{}'", t))
                .collect::<Vec<_>>()
                .join(", ")
        ))
        .map_err(|e| e.to_string())?;

    let locations: Vec<(String, String)> = stmt
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    conn.execute(
        "DELETE FROM location_appearances WHERE scene_id = ?1;",
        [scene_id],
    )
    .map_err(|e| format!("Error borrando las localizaciones de la escena: {}", e))?;

    if locations.is_empty() {
        return Ok(());
    }

    let names: Vec<String> = locations.iter().map(|(_, name)| name.clone()).collect();
    let text = plain_text_of(content);
    let matched = find_location_references(&text, &names);

    if matched.is_empty() {
        return Ok(());
    }

    let (chapter_id, part_id) = manuscript::chapter_and_part_of(conn, scene_id);

    for index in matched {
        let (location_id, _) = &locations[index];
        let id = Uuid::new_v4().to_string();
        let now = chrono::Utc::now().to_rfc3339();

        conn.execute(
            "INSERT OR REPLACE INTO location_appearances (id, location_id, scene_id, chapter_id, part_id, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6);",
            (&id, location_id, scene_id, &chapter_id, &part_id, &now),
        )
        .map_err(|e| format!("Error anotando la localizacion: {}", e))?;
    }

    Ok(())
}

/// Vuelve a mirar todas las escenas del manuscrito.
///
/// Las escenas importadas o escritas antes de que existiera esta tabla no
/// tienen localizaciones anotadas: este comando las reconstruye.
#[tauri::command]
pub fn rebuild_location_tracking(state: State<'_, AppState>) -> Result<i64, String> {
    rebuild_location_tracking_impl(&state)
}

/// La reconstruccion, separada del comando para poder probarla.
pub fn rebuild_location_tracking_impl(state: &AppState) -> Result<i64, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando el estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    conn.execute("DELETE FROM location_appearances;", [])
        .map_err(|e| format!("Error limpiando las localizaciones: {}", e))?;

    let mut stmt = conn
        .prepare("SELECT node_id, content FROM scene_contents;")
        .map_err(|e| e.to_string())?;

    let scenes: Vec<(String, Option<String>)> = stmt
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    let mut total = 0i64;
    for (scene_id, content) in scenes {
        if let Some(content) = content {
            update_location_tracking_for_scene(conn, &scene_id, &content)?;
            total += conn
                .query_row(
                    "SELECT COUNT(*) FROM location_appearances WHERE scene_id = ?1;",
                    [&scene_id],
                    |row| row.get(0),
                )
                .unwrap_or(0);
        }
    }

    Ok(total)
}

/// El texto plano de un contenido de escena.
///
/// El contenido guardado es JSON del editor; si no se puede leer como JSON se
/// usa tal cual.
fn plain_text_of(content: &str) -> String {
    match serde_json::from_str::<serde_json::Value>(content) {
        Ok(value) => characters::extract_plain_text_from_json(&value),
        Err(_) => content.to_string(),
    }
}

/// Divide un texto en palabras, conservando las mayusculas.
fn split_words(text: &str) -> Vec<&str> {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .collect()
}

/// Devuelve los indices de los nombres que aparecen en el texto.
///
/// Un nombre cuenta cuando sus palabras aparecen seguidas en el texto, sin
/// importar las mayusculas, y la primera de ellas va escrita en mayuscula:
/// "La Ciudad" es un lugar, "la ciudad" es una frase.
fn find_location_references(text: &str, names: &[String]) -> Vec<usize> {
    let words = split_words(text);
    let lowered: Vec<String> = words.iter().map(|w| w.to_lowercase()).collect();

    let mut found = Vec::new();

    for (index, name) in names.iter().enumerate() {
        let name_words = split_words(name);

        // Sin palabras, o con un nombre que no empieza por mayuscula, no hay
        // nada que buscar.
        if name_words.is_empty() {
            continue;
        }
        if !starts_uppercase(name_words[0]) {
            continue;
        }

        let name_lowered: Vec<String> = name_words.iter().map(|w| w.to_lowercase()).collect();
        if name_lowered.len() > lowered.len() {
            continue;
        }

        for start in 0..=(lowered.len() - name_lowered.len()) {
            let same = name_lowered
                .iter()
                .enumerate()
                .all(|(k, word)| lowered[start + k] == *word);
            if !same {
                continue;
            }
            if !starts_uppercase(words[start]) {
                continue;
            }
            found.push(index);
            break;
        }
    }

    found
}

/// Si una palabra empieza por mayuscula.
fn starts_uppercase(word: &str) -> bool {
    word.chars().next().map(|c| c.is_uppercase()).unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn nombres() -> Vec<String> {
        vec![
            "La Ciudad".to_string(),
            "El Mercado".to_string(),
            "La Biblioteca".to_string(),
            "Refugio".to_string(),
        ]
    }

    #[test]
    fn encuentra_el_lugar_cuando_esta_en_mayusculas() {
        let texto = "Serena llego a La Ciudad al anochecer.";
        let encontrados = find_location_references(texto, &nombres());
        assert_eq!(encontrados, vec![0]);
    }

    #[test]
    fn ignora_el_nombre_en_minusculas() {
        let texto = "Salio de la ciudad sin mirar atras.";
        assert!(find_location_references(texto, &nombres()).is_empty());
    }

    #[test]
    fn encuentra_varios_lugares() {
        let texto = "Del El Mercado no se.move a La Biblioteca.";
        let encontrados = find_location_references(texto, &nombres());
        assert_eq!(encontrados, vec![1, 2]);
    }

    #[test]
    fn no_confunde_un_lugar_con_otro_que_lo_contiene() {
        let texto = "Vio El Mercadeo del pueblo.";
        assert!(find_location_references(texto, &nombres()).is_empty());
    }

    #[test]
    fn no_busca_nombres_que_no_empiezan_por_mayuscula() {
        let texto = "un refugio calido";
        assert!(find_location_references(texto, &nombres()).is_empty());
    }
}
