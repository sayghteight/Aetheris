//! Menciones en el texto y el lore disponible para una escena.

use super::*;
use std::collections::HashMap;

/// Una entidad del universo, tal y como se busca en el texto.
type EntidadMencion = (String, String, String, Vec<String>);

/// Convierte los nombres de las entidades en enlaces a su ficha.
///
/// Solo se toca el texto que hay entre etiquetas, y el texto se conserva tal
/// y como lo ha escrito la autora: el enlace no lo cambia. Los enlaces que ya
/// existen se dejan como estan.
///
/// Los nombres van del mas largo al mas corto, asi que "Ciudad de Bronce" gana
/// a "Bronce", y todos se buscan en una sola pasada, de modo que un enlace no
/// puede quedar dentro de otro.
fn convert_text_to_mentions(html: &str, entities: &[EntidadMencion]) -> String {
    // Todas las formas de escribir el nombre de cada entidad.
    let mut formas: Vec<(String, String, String, String)> = Vec::new();

    for (id, name, entry_type, aliases) in entities {
        let mut propias = vec![name.clone()];
        propias.extend(aliases.iter().cloned());

        for forma in propias {
            let forma = forma.trim().to_string();
            if forma.chars().count() < 3 {
                continue;
            }
            formas.push((forma, id.clone(), name.clone(), entry_type.clone()));
        }
    }

    if formas.is_empty() {
        return html.to_string();
    }

    formas.sort_by(|a, b| b.0.chars().count().cmp(&a.0.chars().count()));

    // De cada forma normalizada sacamos la entidad a la que apunta: asi el
    // mismo nombre escrito de otra manera ("Rurik" o "Rúrik") lleva al mismo
    // sitio.
    let mut destino: HashMap<String, (String, String, String)> = HashMap::new();
    for (forma, id, name, entry_type) in &formas {
        let clave = crate::mentions::normalizar(forma);
        destino
            .entry(clave)
            .or_insert_with(|| (id.clone(), name.clone(), entry_type.clone()));
    }

    let alternativas = formas
        .iter()
        .map(|(forma, _, _, _)| regex::escape(forma))
        .collect::<Vec<_>>()
        .join("|");
    // El crate de regex de Rust no admite mirar hacia delante ni hacia atras,
    // asi que los limites de palabra se comprueban despues, sobre el texto.
    let patron = format!(r"(?i)({})", alternativas);
    let re = match regex::Regex::new(&patron) {
        Ok(r) => r,
        Err(_) => return html.to_string(),
    };

    // Los enlaces que ya hay se dejan intactos: su contenido no se busca.
    let re_enlace = regex::Regex::new(
        r"(?s)<span[^>]*data-(?:entity-link|character-mention)[^>]*>.*?</span>",
    )
    .unwrap();
    let enlaces: Vec<(usize, usize)> = re_enlace
        .find_iter(html)
        .map(|m| (m.start(), m.end()))
        .collect();

    // El texto es lo que hay entre etiquetas. Se envuelve el HTML entre dos
    // signos para que tambien se busquen el texto del principio y el del
    // final, que si no quedarian fuera.
    let envuelto = format!(">{}<", html);
    let re_texto = regex::Regex::new(r">([^<]+)<").unwrap();

    let mut salida = String::with_capacity(html.len());
    let mut ultima = 0usize;

    for captura in re_texto.captures_iter(&envuelto) {
        let texto = captura.get(1).unwrap();
        // Las posiciones del texto envuelto se mueven una posicion.
        let inicio = texto.start().saturating_sub(1);
        let fin = texto.end().saturating_sub(1);

        // ¿El texto esta dentro de un enlace que ya existe?
        if enlaces.iter().any(|(a, b)| *a <= inicio && fin <= *b) {
            continue;
        }

        let convertido = re.replace_all(texto.as_str(), |coincidencia: &regex::Captures| {
            let encontrada = match coincidencia.get(1) {
                Some(m) => m,
                None => return String::new(),
            };
            let original = encontrada.as_str();

            // El nombre tiene que ser una palabra suelta: si va pegado a otra
            // ("Anastasio" no es "Ana") no se enlaza.
            let antes = texto.as_str()[..encontrada.start()].chars().last();
            let despues = texto.as_str()[encontrada.end()..].chars().next();
            let pegado = antes.map(|c| c.is_alphanumeric() || c == '_').unwrap_or(false)
                || despues.map(|c| c.is_alphanumeric() || c == '_').unwrap_or(false);
            if pegado {
                return original.to_string();
            }

            match destino.get(&crate::mentions::normalizar(original)) {
                Some((id, name, entry_type)) => format!(
                    r#"<span data-entity-link data-id="{}" data-name="{}" data-type="{}" data-source="name">{}</span>"#,
                    id, name, entry_type, original
                ),
                None => original.to_string(),
            }
        });

        if convertido == texto.as_str() {
            continue;
        }

        salida.push_str(&html[ultima..inicio]);
        salida.push_str(&convertido);
        ultima = fin;
    }

    salida.push_str(&html[ultima..]);
    salida
}

#[tauri::command]
pub fn auto_convert_mentions(state: State<'_, AppState>, content: String) -> Result<String, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // Las entidades viven en el universo, que puede estar en el archivo
    // compartido de la saga.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    // Get all universe entries
    let mut entry_stmt = conn
        .prepare(
            "SELECT e.id, e.name, e.entry_type, COALESCE(e.aliases, '[]')
             FROM universe_entries e
             JOIN universe_entry_types t ON t.id = e.entry_type
             WHERE t.detect_mentions = 1
             ORDER BY LENGTH(e.name) DESC;",
        )
        .map_err(|e| e.to_string())?;

    let entries: Vec<EntidadMencion> = entry_stmt
        .query_map([], |row| {
            let aliases_json: String = row.get(3)?;
            let aliases = serde_json::from_str::<Vec<String>>(&aliases_json).unwrap_or_default();
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                aliases,
            ))
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    let result = convert_text_to_mentions(&content, &entries);

    Ok(result)
}

/// Apariciones de las entidades del universo en el manuscrito.
///
/// Lee la tabla de apariciones, que se recalcula al guardar cada escena: lo
/// que cuenta el Lore Master es exactamente lo que cuenta el corkboard.
///
/// Devuelve dos vistas de lo mismo: las escenas en las que aparece cada
/// entidad (para la ficha del Lore Master) y las entidades que aparecen en
/// cada escena (para las etiquetas del arbol).
#[tauri::command]
pub fn get_lore_appearances(state: State<'_, AppState>) -> Result<LoreAppearances, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // Las escenas y las apariciones estan en la novela; los nombres de las
    // entidades, en el universo, que puede estar en el archivo de la saga.
    let universo = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => conn,
    };

    lore_appearances_impl(conn, universo)
}

/// El calculo de las apariciones, separado del comando para poder probarlo.
pub fn lore_appearances_impl(conn: &Connection, universo: &Connection) -> Result<LoreAppearances, String> {
    // Escenas con su titulo y su capitulo. El capitulo puede ser el padre o
    // el abuelo, cuando el padre es una parte.
    let mut scene_stmt = conn
        .prepare(
            "SELECT s.id, s.title,
                    COALESCE(
                      (SELECT c.title FROM manuscript_nodes c
                        WHERE c.id = s.parent_id AND c.type = 'chapter'),
                      (SELECT c.title FROM manuscript_nodes c
                        WHERE c.id = (SELECT p.parent_id FROM manuscript_nodes p WHERE p.id = s.parent_id)
                          AND c.type = 'chapter'),
                      '')
             FROM manuscript_nodes s
             WHERE s.type = 'scene'
             ORDER BY s.sort_order ASC;",
        )
        .map_err(|e| e.to_string())?;

    let escenas: Vec<(String, String, String)> = scene_stmt
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    let titulos: std::collections::HashMap<String, (String, String)> = escenas
        .into_iter()
        .map(|(id, titulo, capitulo)| (id, (capitulo, titulo)))
        .collect();

    // Las apariciones de la novela, sin las que la autora ha excluido.
    let mut app_stmt = conn
        .prepare(
            "SELECT a.scene_id, a.entity_id
             FROM entity_appearances a
             WHERE a.kind != 'excluded'
             ORDER BY a.entity_id ASC;",
        )
        .map_err(|e| e.to_string())?;

    // Los nombres de las entidades, que estan en el universo.
    let mut ent_stmt = universo
        .prepare("SELECT id, name, entry_type FROM universe_entries;")
        .map_err(|e| e.to_string())?;

    let entidades: std::collections::HashMap<String, (String, String)> = {
        let filas = ent_stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    (row.get::<_, String>(1)?, row.get::<_, String>(2)?),
                ))
            })
            .map_err(|e| e.to_string())?;
        filas.filter_map(|r| r.ok()).collect()
    };

    let apariciones: Vec<(String, String)> = {
        let filas = app_stmt
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .map_err(|e| e.to_string())?;
        filas.filter_map(|r| r.ok()).collect()
    };

    let mut by_entity: std::collections::HashMap<String, Vec<EntityAppearance>> =
        std::collections::HashMap::new();
    let mut by_scene: std::collections::HashMap<String, Vec<SceneEntity>> =
        std::collections::HashMap::new();

    for (scene_id, entity_id) in apariciones {
        // Una entidad que ya no existe —se borro de la saga— no cuenta.
        let Some((name, entry_type)) = entidades.get(&entity_id) else {
            continue;
        };

        let (chapter_title, scene_title) = match titulos.get(&scene_id) {
            Some((capitulo, titulo)) => (capitulo.clone(), titulo.clone()),
            None => (String::new(), String::new()),
        };

        by_scene
            .entry(scene_id.clone())
            .or_default()
            .push(SceneEntity {
                id: entity_id.clone(),
                name: name.clone(),
                entry_type: entry_type.clone(),
            });

        by_entity
            .entry(entity_id)
            .or_default()
            .push(EntityAppearance {
                chapter_title,
                scene_title,
                scene_id,
            });
    }

    Ok(LoreAppearances { by_entity, by_scene })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entidades() -> Vec<EntidadMencion> {
        vec![
            (
                "e-ana".to_string(),
                "Ana".to_string(),
                "character".to_string(),
                vec!["la Nina".to_string()],
            ),
            (
                "e-ciudad".to_string(),
                "Ciudad de Bronce".to_string(),
                "location".to_string(),
                vec![],
            ),
        ]
    }

    #[test]
    fn el_nombre_de_un_parrafo_se_convierte_en_enlace() {
        let html = "<p>Ana entro en la ciudad.</p>";
        let resultado = convert_text_to_mentions(html, &entidades());

        assert!(
            resultado.contains(
                r#"<span data-entity-link data-id="e-ana" data-name="Ana" data-type="character""#
            ),
            "el nombre deberia quedar enlazado: {}",
            resultado
        );
    }

    #[test]
    fn el_enlace_no_cambia_el_texto() {
        let html = "<p>Ana entro en la ciudad.</p>";
        let resultado = convert_text_to_mentions(html, &entidades());

        assert!(
            resultado.contains(">Ana</span>"),
            "el texto deberia quedar tal cual: {}",
            resultado
        );
        assert!(!resultado.contains("@Ana"), "no debe quedar la arroba");
    }

    #[test]
    fn los_alias_tambien_se_convierten() {
        let html = "<p>la Nina corrio.</p>";
        let resultado = convert_text_to_mentions(html, &entidades());

        assert!(
            resultado.contains(r#"data-id="e-ana""#),
            "el alias deberia quedar enlazado: {}",
            resultado
        );
    }

    #[test]
    fn una_palabra_mas_larga_no_se_enlaza() {
        let html = "<p>Anastasiollego.</p>";
        let resultado = convert_text_to_mentions(html, &entidades());

        assert!(
            !resultado.contains("data-entity-link"),
            "no debe enlazar: {}",
            resultado
        );
    }

    #[test]
    fn los_enlaces_que_ya_existen_no_se_tocan() {
        let html = r#"<p><span data-entity-link data-id="e-ana" data-name="Ana" data-type="character">Ana</span></p>"#;
        let resultado = convert_text_to_mentions(html, &entidades());

        assert_eq!(
            resultado.matches("data-entity-link").count(),
            1,
            "no debe duplicar el enlace: {}",
            resultado
        );
    }

    #[test]
    fn el_nombre_mas_largo_gana() {
        let html = "<p>Ciudad de Bronce ardia.</p>";
        let resultado = convert_text_to_mentions(html, &entidades());

        assert!(
            resultado.contains(">Ciudad de Bronce</span>"),
            "{}",
            resultado
        );
    }
}

// ─── App Settings (local, outside project file) ──────────────────────────────
