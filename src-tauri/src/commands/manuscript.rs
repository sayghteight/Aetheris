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

    // El manuscrito tiene dos niveles: el capitulo en la raiz y la escena
    // dentro del capitulo. Nada mas.
    match node_type.as_str() {
        "chapter" => {
            if parent_id.is_some() {
                return Err("Un capitulo cuelga de la raiz del manuscrito".to_string());
            }
        }
        "scene" => {
            if let Some(padre) = &parent_id {
                let tipo_padre: Option<String> = conn
                    .query_row(
                        "SELECT type FROM manuscript_nodes WHERE id = ?1;",
                        [padre],
                        |row| row.get(0),
                    )
                    .ok();

                match tipo_padre.as_deref() {
                    Some("chapter") => {}
                    Some(_) => return Err("Una escena cuelga de un capitulo".to_string()),
                    None => return Err("El capitulo de la escena no existe".to_string()),
                }
            }
        }
        _ => return Err("Solo se pueden crear capitulos y escenas".to_string()),
    }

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
    let (db_guard, saga_guard) = state.conexiones()?;
    let conn = db_guard.as_ref().ok_ok_or("No hay proyecto abierto")?;
    // La linea temporal puede estar en el archivo compartido de la saga.
    let universo = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => conn,
    };

    delete_manuscript_node_impl(conn, universo, &id)
}

/// El borrado de un nodo, con las conexiones ya cogidas.
pub fn delete_manuscript_node_impl(
    conn: &Connection,
    universo: &Connection,
    id: &str,
) -> Result<(), String> {
    // Al borrar un capitulo se borran tambien sus escenas, asi que hay que
    // saber cuales son para dejar la linea temporal sin escenas que ya no
    // existen.
    let descendientes = ids_con_descendientes(conn, id);

    conn.execute("DELETE FROM manuscript_nodes WHERE id = ?1;", [id])
        .map_err(|e| format!("Error eliminando nodo: {}", e))?;

    // Los eventos que apuntaban a estas escenas se quedan sin escena. Antes lo
    // hacia la clave foranea, pero la linea temporal puede vivir en el archivo
    // de la saga y esa clave no puede cruzar dos bases de datos.
    for escena in &descendientes {
        universo
            .execute(
                "UPDATE timeline_events SET scene_id = NULL WHERE scene_id = ?1;",
                [escena],
            )
            .map_err(|e| format!("Error actualizando la linea temporal: {}", e))?;
    }

    // El manuscrito ha cambiado de tamaño: el total de palabras se vuelve a
    // contar para que las métricas no se queden desfasadas.
    let _ = recalculate_total_words(conn);

    Ok(())
}

/// Los identificadores de un nodo y de todos sus descendientes.
///
/// Al borrar un capitulo, sus escenas se borran con el, asi que hay que saber
/// cuales son para que nada se quede apuntando a una escena que ya no existe.
fn ids_con_descendientes(conn: &Connection, id: &str) -> Vec<String> {
    let mut stmt = match conn.prepare(
        "WITH RECURSIVE descendientes(id) AS (
            SELECT id FROM manuscript_nodes WHERE id = ?1
            UNION ALL
            SELECT n.id FROM manuscript_nodes n JOIN descendientes d ON n.parent_id = d.id
         )
         SELECT id FROM descendientes;",
    ) {
        Ok(stmt) => stmt,
        Err(_) => return vec![id.to_string()],
    };

    let ids = stmt
        .query_map([id], |row| row.get::<_, String>(0))
        .map(|filas| filas.filter_map(|f| f.ok()).collect::<Vec<String>>())
        .unwrap_or_default();

    if ids.is_empty() {
        vec![id.to_string()]
    } else {
        ids
    }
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

    let (old_parent_id, node_type) = match node {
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

    // El arbol tiene dos niveles: el capitulo cuelga de la raiz y la escena
    // cuelga de un capitulo.
    match node_type.as_str() {
        "chapter" => {
            if new_parent_id.is_some() {
                return Err("Un capitulo cuelga de la raiz del manuscrito".to_string());
            }
        }
        "scene" => {
            if let Some(parent_id) = &new_parent_id {
                let parent_type: Option<String> = conn
                    .query_row(
                        "SELECT type FROM manuscript_nodes WHERE id = ?1;",
                        [parent_id],
                        |row| row.get(0),
                    )
                    .ok();

                match parent_type.as_deref() {
                    Some("chapter") => {}
                    Some(_) => return Err("Una escena cuelga de un capitulo".to_string()),
                    None => return Err("El destino no existe".to_string()),
                }
            }
        }
        _ => {}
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
                "INSERT INTO entity_appearances (id, entity_id, scene_id, kind)
                 VALUES ('ap1', 'serena', 'e1', 'mention');",
                [],
            )
            .unwrap();
        }

        move_manuscript_node_impl(&state, "e1".to_string(), Some("c2".to_string()), 0).unwrap();

        let conn = state.db.lock().unwrap();
        let conn = conn.as_ref().unwrap();

        // El capitulo no se guarda en la aparicion: se deduce de donde esta
        // la escena, asi que cambia en cuanto la escena se mueve.
        let capitulo: String = conn
            .query_row(
                "SELECT COALESCE(
                    (SELECT c.title FROM manuscript_nodes c
                      WHERE c.id = (SELECT p.parent_id FROM manuscript_nodes p WHERE p.id = m.parent_id)
                        AND c.type = 'chapter'),
                    (SELECT c.title FROM manuscript_nodes c
                      WHERE c.id = m.parent_id AND c.type = 'chapter')
                 ) FROM manuscript_nodes m WHERE m.id = 'e1';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(capitulo, "Capitulo II");

        // Y la aparicion sigue siendo la misma: no hay que repararla.
        let scenes: i32 = conn
            .query_row(
                "SELECT COUNT(*) FROM entity_appearances WHERE scene_id = 'e1';",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(scenes, 1);
    }
}
