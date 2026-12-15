//! Analisis de estilo del manuscrito.
//!
//! El comando lee las escenas del manuscrito con su texto plano y devuelve el
//! informe: frases que se repiten, muletillas, palabras que se repiten dentro
//! de la misma escena y un resumen de como se escribe.

use super::*;

/// Lee las escenas del manuscrito con su texto plano.
///
/// Se quedan solo las escenas: los capitulos, las partes y las carpetas no
/// tienen texto propio.
fn load_scenes(conn: &Connection) -> Result<Vec<SceneText>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT n.id, n.title, COALESCE(c.plain_text, '')
             FROM manuscript_nodes n
             JOIN scene_contents c ON c.node_id = n.id
             WHERE n.type = 'scene'
             ORDER BY n.sort_order ASC;",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |row| {
            Ok(SceneText {
                id: row.get(0)?,
                title: row.get(1)?,
                text: row.get(2)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut escenas = Vec::new();
    for row in rows {
        escenas.push(row.map_err(|e| e.to_string())?);
    }

    Ok(escenas)
}

/// Devuelve el informe de estilo del manuscrito abierto.
#[tauri::command]
pub fn get_style_report(state: State<'_, AppState>) -> Result<StyleReport, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    get_style_report_impl(conn)
}

/// Logica del informe, separada del comando para poder probarla.
pub fn get_style_report_impl(conn: &Connection) -> Result<StyleReport, String> {
    let escenas = load_scenes(conn)?;
    Ok(analyze_scenes(&escenas))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn conexion_de_prueba(root: &std::path::Path) -> Connection {
        let conn = Connection::open(root.join("proyecto.aer")).unwrap();
        crate::database::initialize_database(&conn).unwrap();
        conn
    }

    #[test]
    fn el_informe_sale_de_las_escenas_del_manuscrito() {
        let root = std::env::temp_dir().join(format!("aetheria-estilo-{}", Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        let conn = conexion_de_prueba(&root);

        conn.execute(
            "INSERT INTO manuscript_nodes (id, title, type, sort_order)
             VALUES ('s1', 'Uno', 'scene', 0);",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO scene_contents (node_id, plain_text)
             VALUES ('s1', 'Un poco de viento. Un poco de viento otra vez.');",
            [],
        )
        .unwrap();

        let informe = get_style_report_impl(&conn).unwrap();

        assert_eq!(informe.scene_count, 1);
        assert_eq!(informe.total_words, 10);
        assert!(informe.filler_words.iter().any(|f| f.word == "un poco"));

        let muletilla = informe.filler_words.iter().find(|f| f.word == "un poco").unwrap();
        assert_eq!(muletilla.count, 2);
        assert_eq!(muletilla.scenes.len(), 1);
        assert_eq!(muletilla.scenes[0].id, "s1");
        assert_eq!(muletilla.scenes[0].title, "Uno");
        assert!(muletilla.scenes[0].sample.contains("viento"));

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn un_proyecto_sin_texto_devuelve_un_informe_vacio() {
        let root = std::env::temp_dir().join(format!("aetheria-estilo-vacio-{}", Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        let conn = conexion_de_prueba(&root);

        conn.execute(
            "INSERT INTO manuscript_nodes (id, title, type, sort_order)
             VALUES ('s1', 'Uno', 'scene', 0);",
            [],
        )
        .unwrap();

        let informe = get_style_report_impl(&conn).unwrap();

        assert_eq!(informe.total_words, 0);
        assert!(informe.repeated_phrases.is_empty());

        let _ = fs::remove_dir_all(&root);
    }
}
