//! Menciones de entidades del universo en el texto de las escenas.
//!
//! La politica de coincidencia esta escrita aqui, en un solo sitio: la usan
//! tanto el guardado de una escena como la lectura de las apariciones. Asi el
//! corkboard, el Lore Master y el arbol del manuscrito cuentan exactamente lo
//! mismo, que es lo que antes no pasaba: cada uno tenia sus propias reglas y
//! sus resultados no coincidian.
//!
//! Vive fuera de `commands` porque la migracion de la base de datos tambien lo
//! necesita: al abrir un proyecto viejo hay que recalcular sus apariciones
//! con las reglas nuevas.

use crate::state::AppState;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;

/// Como se ha establecido una aparicion.
pub const APPEARANCE_MENTION: &str = "mention";
/// La ha marcado la autora.
pub const APPEARANCE_MANUAL: &str = "manual";
/// La autora la ha quitado, aunque el texto la mencione.
pub const APPEARANCE_EXCLUDED: &str = "excluded";

/// El nombre mas corto que se busca en el texto.
///
/// Con dos letras cualquier palabra haria coincidir: "La" esta en todas
/// partes.
const MIN_NOMBRE: usize = 3;

/// Una entidad del universo y las otras formas de escribir su nombre.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct MentionCandidate {
    pub id: String,
    pub name: String,
    pub aliases: Vec<String>,
}

/// Quita el acento de un caracter.
///
/// Se cubren las letras acentuadas de uso habitual en castellano, frances,
/// portugues, italiano y aleman: las demas se dejan como estan.
fn sin_acento(c: char) -> char {
    match c {
        'á' | 'à' | 'ä' | 'â' | 'ã' | 'å' | 'ā' => 'a',
        'é' | 'è' | 'ë' | 'ê' | 'ē' => 'e',
        'í' | 'ì' | 'ï' | 'î' | 'ī' => 'i',
        'ó' | 'ò' | 'ö' | 'ô' | 'õ' | 'ō' => 'o',
        'ú' | 'ù' | 'ü' | 'û' | 'ū' => 'u',
        'ñ' => 'n',
        'ç' => 'c',
        'ý' | 'ÿ' => 'y',
        _ => c,
    }
}

/// Pasa un texto a la forma en la que se comparan los nombres: minusculas y
/// sin acentos, para que "Caceres" y "cáceres" sean la misma palabra.
pub fn normalizar(texto: &str) -> String {
    texto.to_lowercase().chars().map(sin_acento).collect()
}

/// Dice si un caracter puede formar parte de una palabra.
fn es_de_palabra(c: char) -> bool {
    c.is_alphanumeric() || c == '_'
}

/// Busca una forma de nombre dentro de un texto ya normalizado.
///
/// Se prueban todas las apariciones, no solo la primera: si la primera va
/// pegada a otra palabra, la entidad puede seguir apareciendo mas adelante.
fn aparece_en(texto: &str, nombre: &str) -> bool {
    if nombre.chars().count() < MIN_NOMBRE {
        return false;
    }

    let mut desde = 0;
    while let Some(pos) = texto[desde..].find(nombre) {
        let inicio = desde + pos;
        let fin = inicio + nombre.len();

        let antes_ok = texto[..inicio]
            .chars()
            .last()
            .map(|c| !es_de_palabra(c))
            .unwrap_or(true);
        let despues_ok = texto[fin..]
            .chars()
            .next()
            .map(|c| !es_de_palabra(c))
            .unwrap_or(true);

        if antes_ok && despues_ok {
            return true;
        }

        // Se avanza hasta el final de la coincidencia: `nombre.len()` es la
        // longitud en bytes de un nombre que ya ha aparecido en el texto, asi
        // que el corte cae siempre entre dos caracteres.
        desde = fin;
        if desde >= texto.len() {
            break;
        }
    }

    false
}

/// Las entidades que se mencionan en un texto.
///
/// Se devuelven los identificadores, en el orden en que estan los candidatos.
pub fn detect_mentions(texto: &str, candidatos: &[MentionCandidate]) -> Vec<String> {
    let texto = normalizar(texto);
    let mut encontradas = Vec::new();

    for candidato in candidatos {
        let mut formas = vec![candidato.name.clone()];
        formas.extend(candidato.aliases.iter().cloned());

        if formas
            .iter()
            .any(|forma| aparece_en(&texto, &normalizar(forma)))
        {
            encontradas.push(candidato.id.clone());
        }
    }

    encontradas
}

/// Las entidades del universo que se pueden mencionar, con sus alias.
///
/// Los tipos que lo tienen apagado no entran: las lineas narrativas no se
/// buscan en el texto, porque a que trama pertenece una escena lo decide la
/// autora y no lo que se nombra en ella.
pub fn read_candidates(conn: &Connection) -> Result<Vec<MentionCandidate>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT e.id, e.name, COALESCE(e.aliases, '[]')
             FROM universe_entries e
             JOIN universe_entry_types t ON t.id = e.entry_type
             WHERE t.detect_mentions = 1
             ORDER BY LENGTH(e.name) DESC;",
        )
        .map_err(|e| e.to_string())?;

    let candidatos = stmt
        .query_map([], |row| {
            let id: String = row.get(0)?;
            let name: String = row.get(1)?;
            let aliases_json: String = row.get(2)?;
            let aliases = serde_json::from_str::<Vec<String>>(&aliases_json).unwrap_or_default();
            Ok(MentionCandidate {
                id,
                name,
                aliases,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    Ok(candidatos)
}

/// Vuelve a calcular las apariciones de una escena.
///
/// Lo que se dedujo del texto se rehace desde cero: las filas que ya no se
/// corresponden con el texto se borran. Las que ha marcado la autora y las
/// que ha excluido se respetan, de modo que una decision suya no la pisa el
/// texto.
///
/// Los nombres se buscan en el universo —que puede estar en el archivo
/// compartido de la saga— y las apariciones se guardan en la novela, que es
/// donde estan las escenas.
pub fn update_appearances_for_scene(
    conn: &Connection,
    universo: &Connection,
    scene_id: &str,
    texto: &str,
) -> Result<(), String> {
    let candidatos = read_candidates(universo)?;
    let detectadas = detect_mentions(texto, &candidatos);

    conn.execute(
        &format!(
            "DELETE FROM entity_appearances WHERE scene_id = ?1 AND kind = '{}';",
            APPEARANCE_MENTION
        ),
        [scene_id],
    )
    .map_err(|e| format!("Error borrando las apariciones de la escena: {}", e))?;

    let ahora = chrono::Utc::now().to_rfc3339();
    for entidad_id in detectadas {
        conn.execute(
            &format!(
                "INSERT INTO entity_appearances (id, entity_id, scene_id, kind, updated_at)
                 VALUES (?1, ?2, ?3, '{}', ?4)
                 ON CONFLICT(entity_id, scene_id) DO NOTHING;",
                APPEARANCE_MENTION
            ),
            (Uuid::new_v4().to_string(), entidad_id, scene_id, &ahora),
        )
        .map_err(|e| format!("Error anotando la aparicion: {}", e))?;
    }

    Ok(())
}

/// Vuelve a calcular las apariciones de todas las escenas.
///
/// Lo necesitan los proyectos cuyo texto se escribio antes de que existiera
/// la tabla de apariciones.
#[tauri::command]
pub fn rebuild_appearances(state: State<'_, AppState>) -> Result<i64, String> {
    rebuild_appearances_impl(&state)
}

/// La reconstruccion, separada del comando para poder probarla.
pub fn rebuild_appearances_impl(state: &AppState) -> Result<i64, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    let universo = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => conn,
    };

    rebuild_appearances_in_conns(conn, universo)
}

/// La reconstruccion con las dos conexiones.
///
/// La primera es la de la novela, donde estan las escenas y las apariciones.
/// La segunda es la del universo, donde estan los nombres de las entidades.
pub fn rebuild_appearances_in_conns(conn: &Connection, universo: &Connection) -> Result<i64, String> {
    conn.execute(
        &format!(
            "DELETE FROM entity_appearances WHERE kind = '{}';",
            APPEARANCE_MENTION
        ),
        [],
    )
    .map_err(|e| format!("Error limpiando las apariciones: {}", e))?;

    let candidatos = read_candidates(universo)?;

    let mut stmt = conn
        .prepare("SELECT node_id, COALESCE(plain_text, '') FROM scene_contents;")
        .map_err(|e| e.to_string())?;
    let escenas: Vec<(String, String)> = stmt
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    let ahora = chrono::Utc::now().to_rfc3339();
    let mut total = 0i64;

    for (scene_id, texto) in escenas {
        for entidad_id in detect_mentions(&texto, &candidatos) {
            conn.execute(
                &format!(
                    "INSERT INTO entity_appearances (id, entity_id, scene_id, kind, updated_at)
                     VALUES (?1, ?2, ?3, '{}', ?4)
                     ON CONFLICT(entity_id, scene_id) DO NOTHING;",
                    APPEARANCE_MENTION
                ),
                (Uuid::new_v4().to_string(), entidad_id, &scene_id, &ahora),
            )
            .map_err(|e| format!("Error anotando la aparicion: {}", e))?;
            total += 1;
        }
    }

    Ok(total)
}

/// Marca o quita una entidad en una escena.
///
/// Marcarla deja una aparicion manual: sirve para los personajes que en el
/// texto solo aparecen con un pronombre o con un apodo. Quitarla deja una
/// marca de exclusion, para que el texto no la vuelva a traer.
///
/// Las dos decisiones se guardan en la misma tabla que las deducidas, de modo
/// que quien las lee (el corkboard, el Lore Master) no distingue de donde
/// sale cada una.
#[tauri::command]
pub fn set_scene_entity(
    state: State<'_, AppState>,
    scene_id: String,
    entity_id: String,
    present: bool,
) -> Result<(), String> {
    set_scene_entity_impl(&state, &scene_id, &entity_id, present)
}

/// El marcado de una entidad en una escena, separado del comando para poder
/// probarlo.
pub fn set_scene_entity_impl(
    state: &AppState,
    scene_id: &str,
    entity_id: &str,
    present: bool,
) -> Result<(), String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    let universo = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => conn,
    };

    set_scene_entity_in_conns(conn, universo, scene_id, entity_id, present)
}

/// El marcado de una entidad, con las dos conexiones.
///
/// La entidad se busca en el universo —puede estar en el archivo de la saga— y
/// la aparicion se guarda en la novela, que es donde estan las escenas.
pub fn set_scene_entity_in_conns(
    conn: &Connection,
    universo: &Connection,
    scene_id: &str,
    entity_id: &str,
    present: bool,
) -> Result<(), String> {
    let existe: i32 = universo
        .query_row(
            "SELECT COUNT(*) FROM universe_entries WHERE id = ?1;",
            [entity_id],
            |row| row.get(0),
        )
        .unwrap_or(0);
    if existe == 0 {
        return Err("La entidad no existe".to_string());
    }

    let ahora = chrono::Utc::now().to_rfc3339();
    let kind = if present {
        APPEARANCE_MANUAL
    } else {
        APPEARANCE_EXCLUDED
    };

    conn.execute(
        "INSERT INTO entity_appearances (id, entity_id, scene_id, kind, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(entity_id, scene_id) DO UPDATE SET kind = excluded.kind, updated_at = excluded.updated_at;",
        (Uuid::new_v4().to_string(), entity_id, scene_id, kind, &ahora),
    )
    .map_err(|e| format!("Error guardando la aparicion: {}", e))?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn candidato(id: &str, name: &str, aliases: &[&str]) -> MentionCandidate {
        MentionCandidate {
            id: id.to_string(),
            name: name.to_string(),
            aliases: aliases.iter().map(|a| a.to_string()).collect(),
        }
    }

    #[test]
    fn encuentra_la_entidad_que_aparece_en_el_texto() {
        let candidatos = vec![candidato("serena", "Serena", &[])];
        let encontradas = detect_mentions("Serena llego a la ciudad", &candidatos);
        assert_eq!(encontradas, vec!["serena".to_string()]);
    }

    #[test]
    fn no_distingue_entre_mayusculas_y_minusculas() {
        let candidatos = vec![candidato("serena", "Serena", &[])];
        assert_eq!(detect_mentions("serena", &candidatos).len(), 1);
        assert_eq!(detect_mentions("SERENA", &candidatos).len(), 1);
    }

    #[test]
    fn no_distingue_entre_con_y_sin_acentos() {
        let candidatos = vec![candidato("caceres", "Cáceres", &[])];
        assert_eq!(detect_mentions("llego a caceres", &candidatos).len(), 1);
    }

    #[test]
    fn no_cuenta_una_palabra_pegada_a_otra() {
        let candidatos = vec![candidato("ana", "Ana", &[])];
        assert!(detect_mentions("Anabel", &candidatos).is_empty());
        assert!(detect_mentions("Ana", &candidatos).len() == 1);
    }

    #[test]
    fn busca_todas_las_apariciones_y_no_solo_la_primera() {
        let candidatos = vec![candidato("rurik", "Rurik", &[])];
        // La primera mencion va pegada a otra palabra: la segunda vale.
        let encontradas = detect_mentions("Ruriks fueUploaded y luego Rurik.callo", &candidatos);
        assert_eq!(encontradas, vec!["rurik".to_string()]);
    }

    #[test]
    fn un_nombre_muy_corto_no_se_busca() {
        let candidatos = vec![candidato("la", "La", &[])];
        assert!(detect_mentions("la casa", &candidatos).is_empty());
    }

    #[test]
    fn los_alias_cuentan_tanto_como_el_nombre() {
        let candidatos = vec![candidato("rurik", "Rurik", &["el Cruzado"])];
        assert_eq!(detect_mentions("el Cruzado llego", &candidatos).len(), 1);
        assert_eq!(detect_mentions("Rurik llego", &candidatos).len(), 1);
    }

    #[test]
    fn cada_entidad_aparece_una_sola_vez() {
        let candidatos = vec![
            candidato("serena", "Serena", &["la capitana"]),
            candidato("kael", "Kael", &[]),
        ];
        let encontradas = detect_mentions("Serena y la capitana con Kael", &candidatos);
        assert_eq!(encontradas, vec!["serena".to_string(), "kael".to_string()]);
    }

    /// Una base de datos en memoria con el esquema del proyecto.
    fn proyecto() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        crate::database::create_schema(&conn).unwrap();
        crate::database::seed_entry_types(&conn).unwrap();
        crate::database::seed_categories(&conn).unwrap();
        conn
    }

    #[test]
    fn al_reconstruir_se_leen_el_texto_de_las_escenas() {
        let conn = proyecto();
        conn.execute(
            "INSERT INTO universe_entries (id, category_id, entry_type, name) VALUES
                ('serena', 'cat-characters', 'character', 'Serena');",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order) VALUES
                ('cap-1', NULL, 'Capitulo I', 'chapter', 1),
                ('esc-1', 'cap-1', 'La llegada', 'scene', 1);",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO scene_contents (node_id, content, plain_text) VALUES
                ('esc-1', '<p>Serena llego.</p>', 'Serena llego.');",
            [],
        )
        .unwrap();

        assert_eq!(rebuild_appearances_in_conns(&conn, &conn).unwrap(), 1);

        let apariciones: i32 = conn
            .query_row(
                "SELECT COUNT(*) FROM entity_appearances
                 WHERE entity_id = 'serena' AND scene_id = 'esc-1';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(apariciones, 1);
    }

    #[test]
    fn al_reconstruir_se_respetan_las_apariciones_marcadas_a_mano() {
        let conn = proyecto();
        conn.execute(
            "INSERT INTO universe_entries (id, category_id, entry_type, name) VALUES
                ('serena', 'cat-characters', 'character', 'Serena');",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order) VALUES
                ('cap-1', NULL, 'Capitulo I', 'chapter', 1),
                ('esc-1', 'cap-1', 'La llegada', 'scene', 1);",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO scene_contents (node_id, content, plain_text) VALUES
                ('esc-1', '<p>Ella llego.</p>', 'Ella llego.');",
            [],
        )
        .unwrap();

        // La escena no menciona a Serena: la marca de la autora se respeta.
        set_scene_entity_in_conns(&conn, &conn, "esc-1", "serena", true).unwrap();

        assert_eq!(rebuild_appearances_in_conns(&conn, &conn).unwrap(), 0);

        let apariciones: i32 = conn
            .query_row(
                "SELECT COUNT(*) FROM entity_appearances
                 WHERE entity_id = 'serena' AND scene_id = 'esc-1' AND kind = 'manual';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(apariciones, 1);
    }

}
