//! Nodos del manuscrito: capitulos, escenas y carpetas.

use super::*;

#[tauri::command]
pub fn get_manuscript_nodes(state: State<'_, AppState>) -> Result<Vec<ManuscriptNode>, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_ok_or("No hay proyecto abierto")?;

    let mut stmt = conn
        .prepare("SELECT id, parent_id, title, type, sort_order, status, color, tags, synopsis, writing_goals, author_notes, created_at, updated_at FROM manuscript_nodes ORDER BY sort_order ASC;")
        .map_err(|e| e.to_string())?;

    let node_iter = stmt
        .query_map([], |row| {
            Ok(ManuscriptNode {
                id: row.get(0)?,
                parent_id: row.get(1)?,
                title: row.get(2)?,
                r#type: row.get(3)?,
                sort_order: row.get(4)?,
                status: row.get(5)?,
                color: row.get(6)?,
                tags: row.get(7)?,
                synopsis: row.get(8)?,
                writing_goals: row.get(9)?,
                author_notes: row.get(10)?,
                created_at: row.get(11)?,
                updated_at: row.get(12)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut nodes = Vec::new();
    for node in node_iter {
        nodes.push(node.map_err(|e| e.to_string())?);
    }

    Ok(nodes)
}

#[tauri::command]
pub fn create_manuscript_node(
    state: State<'_, AppState>,
    parent_id: Option<String>,
    title: String,
    node_type: String,
) -> Result<ManuscriptNode, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_ok_or("No hay proyecto abierto")?;

    let id = Uuid::new_v4().to_string();
    
    // Obtener el siguiente número de orden
    let sort_order: i32 = conn
        .query_row(
            "SELECT COALESCE(MAX(sort_order), 0) + 1 FROM manuscript_nodes WHERE parent_id IS ?1;",
            [&parent_id],
            |row| row.get(0),
        )
        .unwrap_or(1);

    conn.execute(
        "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order) VALUES (?1, ?2, ?3, ?4, ?5);",
        (&id, &parent_id, &title, &node_type, &sort_order),
    )
    .map_err(|e| format!("Error creando nodo: {}", e))?;

    // Si es una escena, inicializar su contenido vacío
    if node_type == "scene" {
        conn.execute(
            "INSERT INTO scene_contents (node_id, content, plain_text) VALUES (?1, ?2, ?3);",
            (&id, &"", &""),
        )
        .map_err(|e| format!("Error inicializando escena: {}", e))?;
    }

    Ok(ManuscriptNode {
        id,
        parent_id,
        title,
        r#type: node_type,
        sort_order,
        status: "draft".to_string(),
        color: None,
        tags: None,
        synopsis: None,
        writing_goals: None,
        author_notes: None,
        created_at: Some(chrono::Utc::now().to_rfc3339()),
        updated_at: Some(chrono::Utc::now().to_rfc3339()),
    })
}

#[tauri::command]
pub fn update_manuscript_node(
    state: State<'_, AppState>,
    id: String,
    title: String,
    status: String,
    color: Option<String>,
    tags: Option<String>,
    synopsis: Option<String>,
    writing_goals: Option<String>,
    author_notes: Option<String>,
) -> Result<ManuscriptNode, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_ok_or("No hay proyecto abierto")?;

    conn.execute(
        "UPDATE manuscript_nodes SET title = ?1, status = ?2, color = ?3, tags = ?4, synopsis = ?5, writing_goals = ?6, author_notes = ?7, updated_at = CURRENT_TIMESTAMP WHERE id = ?8;",
        (&title, &status, &color, &tags, &synopsis, &writing_goals, &author_notes, &id),
    )
    .map_err(|e| format!("Error actualizando nodo: {}", e))?;

    let mut stmt = conn
        .prepare("SELECT id, parent_id, title, type, sort_order, status, color, tags, synopsis, writing_goals, author_notes, created_at, updated_at FROM manuscript_nodes WHERE id = ?1;")
        .map_err(|e| e.to_string())?;

    let node = stmt
        .query_row([&id], |row| {
            Ok(ManuscriptNode {
                id: row.get(0)?,
                parent_id: row.get(1)?,
                title: row.get(2)?,
                r#type: row.get(3)?,
                sort_order: row.get(4)?,
                status: row.get(5)?,
                color: row.get(6)?,
                tags: row.get(7)?,
                synopsis: row.get(8)?,
                writing_goals: row.get(9)?,
                author_notes: row.get(10)?,
                created_at: row.get(11)?,
                updated_at: row.get(12)?,
            })
        })
        .map_err(|e| format!("Nodo no encontrado: {}", e))?;

    Ok(node)
}

#[tauri::command]
pub fn delete_manuscript_node(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_ok_or("No hay proyecto abierto")?;

    conn.execute("DELETE FROM manuscript_nodes WHERE id = ?1;", [&id])
        .map_err(|e| format!("Error eliminando nodo: {}", e))?;

    // El manuscrito ha cambiado de tamaño: el total de palabras se vuelve a
    // contar para que las métricas no se queden desfasadas.
    let _ = recalculate_total_words(conn);

    Ok(())
}

// ─── Mover nodos por el arbol ────────────────────────────────────────────────

/// Mueve un nodo a otro sitio del manuscrito.
///
/// `new_parent_id` es el padre al que pasa (nulo para dejarlo en la raiz) y
/// `new_index` la posicion que ocupa entre sus hermanos. Devuelve como estaba
/// todo lo afectado, que es lo que permite deshacer el cambio.
#[tauri::command]
pub fn move_manuscript_node(
    state: State<'_, AppState>,
    node_id: String,
    new_parent_id: Option<String>,
    new_index: i32,
) -> Result<Vec<NodeOrder>, String> {
    move_manuscript_node_impl(&state, node_id, new_parent_id, new_index)
}

/// La logica del movimiento, separada del comando para poder probarla.
pub fn move_manuscript_node_impl(
    state: &AppState,
    node_id: String,
    new_parent_id: Option<String>,
    new_index: i32,
) -> Result<Vec<NodeOrder>, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_ok_or("No hay proyecto abierto")?;

    // El nodo que se mueve.
    let node: Option<(Option<String>, String)> = conn
        .query_row(
            "SELECT parent_id, type FROM manuscript_nodes WHERE id = ?1;",
            [&node_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .ok();

    let (old_parent_id, _node_type) = match node {
        Some(n) => n,
        None => return Err("El nodo no existe".to_string()),
    };

    // El destino tiene que existir y no puede ser una escena.
    if let Some(parent_id) = &new_parent_id {
        let parent_type: Option<String> = conn
            .query_row(
                "SELECT type FROM manuscript_nodes WHERE id = ?1;",
                [parent_id],
                |row| row.get(0),
            )
            .ok();

        match parent_type.as_deref() {
            None => return Err("El destino no existe".to_string()),
            Some("scene") => {
                return Err("Una escena no puede contener otras escenas".to_string())
            }
            Some(_) => {}
        }

        // Un nodo no puede meterse dentro de si mismo.
        if is_descendant(conn, parent_id, &node_id)? {
            return Err("Un nodo no puede meterse dentro de si mismo".to_string());
        }
    }

    // Como estaba todo lo que va a cambiar: los hijos del padre de origen y
    // los del padre de destino. Con esto se deshace el movimiento.
    let mut before = snapshot_of(conn, &old_parent_id, &new_parent_id, &node_id)?;

    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("Error iniciando la transaccion: {}", e))?;

    // Los hijos del padre de destino, sin el nodo que se mueve.
    let mut target_children = children_of(&tx, new_parent_id.as_deref())?
        .into_iter()
        .filter(|(id, _)| id != &node_id)
        .collect::<Vec<_>>();
    target_children.sort_by_key(|(_, order)| *order);

    let index = new_index.clamp(0, target_children.len() as i32) as usize;
    target_children.insert(index, (node_id.clone(), 0));

    // Se escribe la posicion de cada hijo del destino.
    for (position, (id, _)) in target_children.iter().enumerate() {
        tx.execute(
            "UPDATE manuscript_nodes SET parent_id = ?1, sort_order = ?2 WHERE id = ?3;",
            (&new_parent_id, (position + 1) as i32, id),
        )
        .map_err(|e| format!("Error moviendo el nodo: {}", e))?;
    }

    // Y la de los que se quedan en el padre de origen, para que no queden
    // huecos ni numeros repetidos.
    if old_parent_id != new_parent_id {
        let mut old_children = children_of(&tx, old_parent_id.as_deref())?
            .into_iter()
            .filter(|(id, _)| id != &node_id)
            .collect::<Vec<_>>();
        old_children.sort_by_key(|(_, order)| *order);

        for (position, (id, _)) in old_children.iter().enumerate() {
            tx.execute(
                "UPDATE manuscript_nodes SET sort_order = ?1 WHERE id = ?2;",
                ((position + 1) as i32, id),
            )
            .map_err(|e| format!("Error reordenando el origen: {}", e))?;
        }
    }

    tx.commit()
        .map_err(|e| format!("Error guardando el movimiento: {}", e))?;

    // Las escenas que se han movido cambian de capitulo y de parte: hay que
    // avisar a las tablas de apariciones.
    refresh_appearance_context(conn, &node_id)?;

    before.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(before)
}

/// Devuelve el arbol a como estaba.
///
/// Recibe la posicion de cada nodo afectado y la deja tal cual. Es lo que
/// usa el deshacer del corkboard.
#[tauri::command]
pub fn restore_node_order(
    state: State<'_, AppState>,
    nodes: Vec<NodeOrder>,
) -> Result<(), String> {
    restore_node_order_impl(&state, nodes)
}

/// La logica de la restauracion, separada del comando para poder probarla.
pub fn restore_node_order_impl(state: &AppState, nodes: Vec<NodeOrder>) -> Result<(), String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_ok_or("No hay proyecto abierto")?;

    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("Error iniciando la transaccion: {}", e))?;

    for node in &nodes {
        tx.execute(
            "UPDATE manuscript_nodes SET parent_id = ?1, sort_order = ?2 WHERE id = ?3;",
            (&node.parent_id, node.sort_order, &node.id),
        )
        .map_err(|e| format!("Error restaurando el nodo: {}", e))?;
    }

    tx.commit()
        .map_err(|e| format!("Error guardando la restauracion: {}", e))?;

    // Los capitulos y las partes de las escenas afectadas vuelven a su sitio.
    for node in &nodes {
        refresh_appearance_context(conn, &node.id)?;
    }

    Ok(())
}

// ─── Ayudas ──────────────────────────────────────────────────────────────────

/// Los hijos de un padre, con su orden.
fn children_of(conn: &Connection, parent_id: Option<&str>) -> Result<Vec<(String, i32)>, String> {
    let mut stmt = conn
        .prepare("SELECT id, sort_order FROM manuscript_nodes WHERE parent_id IS ?1 ORDER BY sort_order ASC;")
        .map_err(|e| e.to_string())?;

    let children: Vec<(String, i32)> = stmt
        .query_map([parent_id], |row| Ok((row.get(0)?, row.get(1)?)))
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    Ok(children)
}

/// Si un nodo cuelga de otro.
///
/// Se sube desde el candidato hasta la raiz buscando al antepasado.
fn is_descendant(conn: &Connection, candidate_id: &str, ancestor_id: &str) -> Result<bool, String> {
    let mut current = candidate_id.to_string();

    // El limite es una red de seguridad: si el arbol tuviera un ciclo, el
    // recorrido no se repite indefinidamente.
    for _ in 0..64 {
        let parent: Option<String> = conn
            .query_row(
                "SELECT parent_id FROM manuscript_nodes WHERE id = ?1;",
                [&current],
                |row| row.get(0),
            )
            .ok()
            .flatten();

        match parent {
            Some(p) => {
                if p == ancestor_id {
                    return Ok(true);
                }
                current = p;
            }
            None => return Ok(false),
        }
    }

    Ok(false)
}

/// La posicion de los nodos que van a cambiar con un movimiento.
fn snapshot_of(
    conn: &Connection,
    old_parent_id: &Option<String>,
    new_parent_id: &Option<String>,
    node_id: &str,
) -> Result<Vec<NodeOrder>, String> {
    let mut snapshot: Vec<NodeOrder> = Vec::new();
    let mut seen: Vec<String> = Vec::new();

    for parent_id in [old_parent_id, new_parent_id] {
        let mut stmt = conn
            .prepare("SELECT id, parent_id, sort_order FROM manuscript_nodes WHERE parent_id IS ?1;")
            .map_err(|e| e.to_string())?;

        let rows: Vec<NodeOrder> = stmt
            .query_map([parent_id.as_deref()], |row| {
                Ok(NodeOrder {
                    id: row.get(0)?,
                    parent_id: row.get(1)?,
                    sort_order: row.get(2)?,
                })
            })
            .map_err(|e| e.to_string())?
            .filter_map(|r| r.ok())
            .collect();

        for row in rows {
            if !seen.contains(&row.id) {
                seen.push(row.id.clone());
                snapshot.push(row);
            }
        }
    }

    // El nodo que se mueve, con su posicion actual.
    let moved: Option<NodeOrder> = conn
        .query_row(
            "SELECT id, parent_id, sort_order FROM manuscript_nodes WHERE id = ?1;",
            [node_id],
            |row| {
                Ok(NodeOrder {
                    id: row.get(0)?,
                    parent_id: row.get(1)?,
                    sort_order: row.get(2)?,
                })
            },
        )
        .ok();

    if let Some(moved) = moved {
        if !seen.contains(&moved.id) {
            snapshot.push(moved);
        }
    }

    Ok(snapshot)
}

/// Vuelve a calcular el capitulo y la parte de las escenas que cuelgan de un
/// nodo, en las tablas de apariciones.
fn refresh_appearance_context(conn: &Connection, node_id: &str) -> Result<(), String> {
    let scenes = scenes_under(conn, node_id)?;

    for scene_id in scenes {
        let (chapter_id, part_id) = chapter_and_part_of(conn, &scene_id);

        conn.execute(
            "UPDATE character_appearances SET chapter_id = ?1, part_id = ?2 WHERE scene_id = ?3;",
            (&chapter_id, &part_id, &scene_id),
        )
        .map_err(|e| format!("Error actualizando las apariciones: {}", e))?;

        conn.execute(
            "UPDATE location_appearances SET chapter_id = ?1, part_id = ?2 WHERE scene_id = ?3;",
            (&chapter_id, &part_id, &scene_id),
        )
        .map_err(|e| format!("Error actualizando las localizaciones: {}", e))?;
    }

    Ok(())
}

/// Las escenas que cuelgan de un nodo, directa o indirectamente.
///
/// Si el nodo es una escena, la lista es la escena misma.
fn scenes_under(conn: &Connection, node_id: &str) -> Result<Vec<String>, String> {
    let node_type: Option<String> = conn
        .query_row(
            "SELECT type FROM manuscript_nodes WHERE id = ?1;",
            [node_id],
            |row| row.get(0),
        )
        .ok();

    if node_type.as_deref() == Some("scene") {
        return Ok(vec![node_id.to_string()]);
    }

    let mut pending = vec![node_id.to_string()];
    let mut visited: Vec<String> = Vec::new();
    let mut scenes: Vec<String> = Vec::new();

    while let Some(current) = pending.pop() {
        if visited.contains(&current) {
            continue;
        }
        visited.push(current.clone());

        let mut stmt = conn
            .prepare("SELECT id, type FROM manuscript_nodes WHERE parent_id = ?1;")
            .map_err(|e| e.to_string())?;

        let children: Vec<(String, String)> = stmt
            .query_map([&current], |row| Ok((row.get(0)?, row.get(1)?)))
            .map_err(|e| e.to_string())?
            .filter_map(|r| r.ok())
            .collect();

        for (id, kind) in children {
            if kind == "scene" {
                scenes.push(id);
            } else {
                pending.push(id);
            }
        }
    }

    Ok(scenes)
}

/// El capitulo y la parte a los que pertenece una escena.
pub fn chapter_and_part_of(conn: &Connection, node_id: &str) -> (String, Option<String>) {
    let parent_id: Option<String> = conn
        .query_row(
            "SELECT parent_id FROM manuscript_nodes WHERE id = ?1;",
            [node_id],
            |row| row.get(0),
        )
        .ok()
        .flatten();

    let parent_id = match parent_id {
        Some(p) => p,
        None => return (node_id.to_string(), None),
    };

    let parent_type: Option<String> = conn
        .query_row(
            "SELECT type FROM manuscript_nodes WHERE id = ?1;",
            [&parent_id],
            |row| row.get(0),
        )
        .ok();

    // El padre puede ser el capitulo o la parte: si es la parte, el capitulo es
    // su padre.
    let chapter_id: String = match parent_type.as_deref() {
        Some("chapter") => parent_id.clone(),
        Some("part") => conn
            .query_row(
                "SELECT parent_id FROM manuscript_nodes WHERE id = ?1 AND type = 'chapter';",
                [&parent_id],
                |row| row.get(0),
            )
            .ok()
            .unwrap_or_else(|| parent_id.clone()),
        _ => parent_id.clone(),
    };

    let part_id: Option<String> = conn
        .query_row(
            "SELECT parent_id FROM manuscript_nodes WHERE id = ?1 AND type = 'part';",
            [&chapter_id],
            |row| row.get(0),
        )
        .ok();

    (chapter_id, part_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Un estado con un manuscrito de dos capitulos y tres escenas.
    fn manuscrito_de_prueba() -> AppState {
        let conn = Connection::open_in_memory().unwrap();
        crate::database::initialize_database(&conn).unwrap();

        conn.execute(
            "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order)
             VALUES ('p1', NULL, 'Acto I', 'part', 1);",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order)
             VALUES ('c1', 'p1', 'Capitulo I', 'chapter', 1);",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order)
             VALUES ('c2', 'p1', 'Capitulo II', 'chapter', 2);",
            [],
        )
        .unwrap();
        for (id, parent, order) in [("e1", "c1", 1), ("e2", "c1", 2), ("e3", "c2", 1)] {
            conn.execute(
                "INSERT INTO manuscript_nodes (id, parent_id, title, type, sort_order)
                 VALUES (?1, ?2, ?1, 'scene', ?3);",
                rusqlite::params![&id, &parent, &order],
            )
            .unwrap();
        }

        let state = AppState::new();
        {
            let mut db = state.db.lock().unwrap();
            *db = Some(conn);
        }
        state
    }

    /// El padre y el orden de un nodo.
    fn sitio(state: &AppState, id: &str) -> (Option<String>, i32) {
        let conn = state.db.lock().unwrap();
        conn.as_ref()
            .unwrap()
            .query_row(
                "SELECT parent_id, sort_order FROM manuscript_nodes WHERE id = ?1;",
                [id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap()
    }

    #[test]
    fn una_escena_pasa_a_otro_capitulo() {
        let state = manuscrito_de_prueba();

        move_manuscript_node_impl(&state, "e1".to_string(), Some("c2".to_string()), 0).unwrap();

        let (parent, order) = sitio(&state, "e1");
        assert_eq!(parent.as_deref(), Some("c2"));
        assert_eq!(order, 1);

        // La escena que estaba delante se queda con el hueco cerrado.
        let (_, order_e2) = sitio(&state, "e2");
        assert_eq!(order_e2, 1);
    }

    #[test]
    fn la_escena_movida_ocupa_el_lugar_indicado() {
        let state = manuscrito_de_prueba();

        move_manuscript_node_impl(&state, "e3".to_string(), Some("c1".to_string()), 1).unwrap();

        // En el capitulo I quedan, en este orden: la primera escena, la que ha
        // llegado y la que ya estaba.
        let (_, first) = sitio(&state, "e1");
        let (_, second) = sitio(&state, "e3");
        let (_, third) = sitio(&state, "e2");
        assert_eq!(first, 1);
        assert_eq!(second, 2);
        assert_eq!(third, 3);
    }

    #[test]
    fn un_nodo_no_puede_meterse_dentro_de_si_mismo() {
        let state = manuscrito_de_prueba();

        let error = move_manuscript_node_impl(&state, "p1".to_string(), Some("c1".to_string()), 0)
            .unwrap_err();
        assert!(error.contains("si mismo"), "el error deberia explicarlo: {}", error);
    }

    #[test]
    fn una_escena_no_puede_meterse_dentro_de_otra_escena() {
        let state = manuscrito_de_prueba();

        let error = move_manuscript_node_impl(&state, "e1".to_string(), Some("e2".to_string()), 0)
            .unwrap_err();
        assert!(error.contains("escena"), "el error deberia explicarlo: {}", error);
    }

    #[test]
    fn el_deshacer_deja_el_arbol_como_estaba() {
        let state = manuscrito_de_prueba();

        let antes = move_manuscript_node_impl(&state, "e1".to_string(), Some("c2".to_string()), 0)
            .unwrap();
        restore_node_order_impl(&state, antes).unwrap();

        let (parent, order) = sitio(&state, "e1");
        assert_eq!(parent.as_deref(), Some("c1"));
        assert_eq!(order, 1);

        let (_, order_e3) = sitio(&state, "e3");
        assert_eq!(order_e3, 1);
    }

    #[test]
    fn al_mover_una_escena_se_actualiza_su_capitulo_en_las_apariciones() {
        let state = manuscrito_de_prueba();
        {
            let conn = state.db.lock().unwrap();
            let conn = conn.as_ref().unwrap();
            // Las apariciones apuntan a entradas del universo: hay que crearlas
            // antes o la clave foranea no deja insertar.
            conn.execute(
                "INSERT INTO universe_entries (id, category_id, entry_type, name)
                 VALUES ('serena', 'cat-characters', 'character', 'Serena');",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO universe_entries (id, category_id, entry_type, name)
                 VALUES ('ciudad', 'cat-locations', 'location', 'La Ciudad');",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO character_appearances (id, character_id, scene_id, chapter_id, part_id)
                 VALUES ('ap1', 'serena', 'e1', 'c1', 'p1');",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO location_appearances (id, location_id, scene_id, chapter_id, part_id)
                 VALUES ('la1', 'ciudad', 'e1', 'c1', 'p1');",
                [],
            )
            .unwrap();
        }

        move_manuscript_node_impl(&state, "e1".to_string(), Some("c2".to_string()), 0).unwrap();

        let conn = state.db.lock().unwrap();
        let conn = conn.as_ref().unwrap();
        let capitulo: String = conn
            .query_row(
                "SELECT chapter_id FROM character_appearances WHERE scene_id = 'e1';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let lugar: String = conn
            .query_row(
                "SELECT chapter_id FROM location_appearances WHERE scene_id = 'e1';",
                [],
                |row| row.get(0),
            )
            .unwrap();

        assert_eq!(capitulo, "c2");
        assert_eq!(lugar, "c2");
    }
}
