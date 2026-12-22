//! Universo: entradas, categorias, relaciones y busqueda.

use super::*;

/// Escapa los comodines de `LIKE` para que la consulta del usuario se
/// comporte como texto literal.
///
/// El patron devuelto solo escapa si la expresion `LIKE` declara el caracter
/// de escape (`ESCAPE '\'`): sin esa clausula los escapes no significan nada
/// y el `%` o el `_` del usuario vuelven a ser comodines.
pub fn like_pattern(query: &str) -> String {
    let escaped = query
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_");
    format!("%{}%", escaped.to_lowercase())
}

#[tauri::command]
pub fn get_universe_data(state: State<'_, AppState>) -> Result<Vec<UniverseCategory>, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // El universo puede estar en el archivo compartido de la saga: entonces
    // todas las novelas de la saga ven los mismos datos.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    let mut stmt = conn
        .prepare("SELECT data FROM universe_state WHERE id = 'default' LIMIT 1;")
        .map_err(|e| e.to_string())?;

    let payload = stmt
        .query_row([], |row| row.get::<_, String>(0))
        .unwrap_or_else(|_| "[]".to_string());

    let data = serde_json::from_str(&payload).unwrap_or_default();
    Ok(data)
}

#[tauri::command]
pub fn save_universe_data(
    state: State<'_, AppState>,
    data: Vec<UniverseCategory>,
) -> Result<Vec<UniverseCategory>, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // El universo puede estar en el archivo compartido de la saga: entonces
    // todas las novelas de la saga ven los mismos datos.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    let payload = serde_json::to_string(&data).map_err(|e| format!("Error serializando universo: {}", e))?;

    conn.execute(
        "INSERT INTO universe_state (id, data, updated_at)
         VALUES ('default', ?1, CURRENT_TIMESTAMP)
         ON CONFLICT(id) DO UPDATE SET
            data = excluded.data,
            updated_at = CURRENT_TIMESTAMP;",
        [&payload],
    )
    .map_err(|e| format!("Error guardando universo: {}", e))?;

    Ok(data)
}

#[tauri::command]
pub fn get_universe(state: State<'_, AppState>) -> Result<WikiData, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // El universo puede estar en el archivo compartido de la saga: entonces
    // todas las novelas de la saga ven los mismos datos.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    // Get categories
    let mut cat_stmt = conn
        .prepare("SELECT id, name, description, icon, color, sort_order, created_at, updated_at FROM universe_categories ORDER BY sort_order ASC;")
        .map_err(|e| e.to_string())?;

    let categories: Vec<WikiCategory> = cat_stmt
        .query_map([], |row| {
            Ok(WikiCategory {
                id: row.get(0)?,
                name: row.get(1)?,
                description: row.get(2)?,
                icon: row.get(3)?,
                color: row.get(4)?,
                sort_order: row.get(5)?,
                created_at: row.get(6)?,
                updated_at: row.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    // Get entry types
    let mut type_stmt = conn
        .prepare("SELECT id, name_es, name_en, icon, color, detect_mentions FROM universe_entry_types;")
        .map_err(|e| e.to_string())?;

    let entry_types: Vec<WikiEntryType> = type_stmt
        .query_map([], |row| {
            Ok(WikiEntryType {
                id: row.get(0)?,
                name_es: row.get(1)?,
                name_en: row.get(2)?,
                icon: row.get(3)?,
                color: row.get(4)?,
                detect_mentions: row.get::<_, i32>(5)? != 0,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    // Get entries
    let mut entry_stmt = conn
        .prepare("SELECT id, category_id, entry_type, name, brief_description, icon, cover_image_id, is_featured, tags, metadata, aliases, created_at, updated_at FROM universe_entries ORDER BY name ASC;")
        .map_err(|e| e.to_string())?;

    let entries: Vec<WikiEntry> = entry_stmt
        .query_map([], |row| {
            let tags_str: Option<String> = row.get(8)?;
            let tags: Vec<String> = tags_str
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or_default();
            let metadata_str: Option<String> = row.get(9)?;
            let metadata: serde_json::Value = metadata_str
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or(serde_json::Value::Null);
            let aliases_str: Option<String> = row.get(10)?;
            let aliases: Vec<String> = aliases_str
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or_default();

            Ok(WikiEntry {
                id: row.get(0)?,
                category_id: row.get(1)?,
                entry_type: row.get(2)?,
                name: row.get(3)?,
                brief_description: row.get(4)?,
                icon: row.get(5)?,
                cover_image_id: row.get(6)?,
                is_featured: row.get(7)?,
                tags,
                metadata,
                aliases,
                created_at: row.get(11)?,
                updated_at: row.get(12)?,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    // Get blocks
    let mut block_stmt = conn
        .prepare("SELECT id, entry_id, block_order, block_type, content, width, title, created_at, updated_at FROM universe_blocks ORDER BY entry_id ASC, block_order ASC;")
        .map_err(|e| e.to_string())?;

    let blocks: Vec<WikiBlock> = block_stmt
        .query_map([], |row| {
            let content_str: String = row.get(4)?;
            let content: serde_json::Value = serde_json::from_str(&content_str)
                .unwrap_or(serde_json::Value::Null);

            Ok(WikiBlock {
                id: row.get(0)?,
                entry_id: row.get(1)?,
                block_order: row.get(2)?,
                block_type: row.get(3)?,
                content,
                width: row.get(5)?,
                title: row.get(6)?,
                created_at: row.get(7)?,
                updated_at: row.get(8)?,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    // Get relations
    let mut rel_stmt = conn
        .prepare("SELECT id, source_entry_id, target_entry_id, relation_type, description, created_at FROM universe_relations;")
        .map_err(|e| e.to_string())?;

    let relations: Vec<WikiRelation> = rel_stmt
        .query_map([], |row| {
            Ok(WikiRelation {
                id: row.get(0)?,
                source_entry_id: row.get(1)?,
                target_entry_id: row.get(2)?,
                relation_type: row.get(3)?,
                description: row.get(4)?,
                created_at: row.get(5)?,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    Ok(WikiData {
        categories,
        entry_types: entry_types,
        entries,
        blocks,
        relations,
    })
}

#[tauri::command]
pub fn create_universe_entry(
    state: State<'_, AppState>,
    entry: WikiEntry,
    blocks: Vec<WikiBlock>,
) -> Result<WikiEntryWithBlocks, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // El universo puede estar en el archivo compartido de la saga: entonces
    // todas las novelas de la saga ven los mismos datos.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    let now = chrono::Utc::now().to_rfc3339();
    let tags_json = serde_json::to_string(&entry.tags).unwrap_or_else(|_| "[]".to_string());
    let metadata_json = serde_json::to_string(&entry.metadata).unwrap_or_else(|_| "{}".to_string());
    let aliases_json = serde_json::to_string(&entry.aliases).unwrap_or_else(|_| "[]".to_string());

    conn.execute(
        "INSERT INTO universe_entries (id, category_id, entry_type, name, brief_description, icon, cover_image_id, is_featured, tags, metadata, aliases, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13);",
        (
            &entry.id,
            &entry.category_id,
            &entry.entry_type,
            &entry.name,
            &entry.brief_description,
            &entry.icon,
            &entry.cover_image_id,
            entry.is_featured,
            &tags_json,
            &metadata_json,
            &aliases_json,
            &now,
            &now,
        ),
    )
    .map_err(|e| format!("Error creando entrada: {}", e))?;

    let mut created_blocks = Vec::new();
    for mut block in blocks {
        block.id = Uuid::new_v4().to_string();
        let content_json = serde_json::to_string(&block.content).unwrap_or_else(|_| "{}".to_string());

        conn.execute(
            "INSERT INTO universe_blocks (id, entry_id, block_order, block_type, content, width, title, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9);",
            (
                &block.id,
                &entry.id,
                block.block_order,
                &block.block_type,
                &content_json,
                &block.width,
                &block.title,
                &now,
                &now,
            ),
        )
        .map_err(|e| format!("Error creando bloque: {}", e))?;

        block.created_at = now.clone();
        block.updated_at = now.clone();
        created_blocks.push(block);
    }

    Ok(WikiEntryWithBlocks {
        entry: WikiEntry {
            created_at: now.clone(),
            updated_at: now,
            ..entry
        },
        blocks: created_blocks,
        relations: vec![],
    })
}

#[tauri::command]
pub fn update_universe_entry(
    state: State<'_, AppState>,
    entry: WikiEntry,
    blocks: Vec<WikiBlock>,
) -> Result<WikiEntryWithBlocks, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // El universo puede estar en el archivo compartido de la saga: entonces
    // todas las novelas de la saga ven los mismos datos.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    let now = chrono::Utc::now().to_rfc3339();
    let tags_json = serde_json::to_string(&entry.tags).unwrap_or_else(|_| "[]".to_string());
    let metadata_json = serde_json::to_string(&entry.metadata).unwrap_or_else(|_| "{}".to_string());
    let aliases_json = serde_json::to_string(&entry.aliases).unwrap_or_else(|_| "[]".to_string());

    conn.execute(
        "UPDATE universe_entries SET category_id = ?2, entry_type = ?3, name = ?4, brief_description = ?5, icon = ?6, cover_image_id = ?7, is_featured = ?8, tags = ?9, metadata = ?10, aliases = ?11, updated_at = ?12 WHERE id = ?1;",
        (
            &entry.id,
            &entry.category_id,
            &entry.entry_type,
            &entry.name,
            &entry.brief_description,
            &entry.icon,
            &entry.cover_image_id,
            entry.is_featured,
            &tags_json,
            &metadata_json,
            &aliases_json,
            &now,
        ),
    )
    .map_err(|e| format!("Error actualizando entrada: {}", e))?;

    // Delete existing blocks and recreate
    conn.execute("DELETE FROM universe_blocks WHERE entry_id = ?1;", [&entry.id])
        .map_err(|e| format!("Error eliminando bloques: {}", e))?;

    let mut created_blocks = Vec::new();
    for mut block in blocks {
        block.id = Uuid::new_v4().to_string();
        let content_json = serde_json::to_string(&block.content).unwrap_or_else(|_| "{}".to_string());

        conn.execute(
            "INSERT INTO universe_blocks (id, entry_id, block_order, block_type, content, width, title, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9);",
            (
                &block.id,
                &entry.id,
                block.block_order,
                &block.block_type,
                &content_json,
                &block.width,
                &block.title,
                &now,
                &now,
            ),
        )
        .map_err(|e| format!("Error creando bloque: {}", e))?;

        block.created_at = now.clone();
        block.updated_at = now.clone();
        created_blocks.push(block);
    }

    // Get relations for this entry
    let mut rel_stmt = conn
        .prepare("SELECT id, source_entry_id, target_entry_id, relation_type, description, created_at FROM universe_relations WHERE source_entry_id = ?1 OR target_entry_id = ?1;")
        .map_err(|e| e.to_string())?;

    let relations: Vec<WikiRelation> = rel_stmt
        .query_map([&entry.id], |row| {
            Ok(WikiRelation {
                id: row.get(0)?,
                source_entry_id: row.get(1)?,
                target_entry_id: row.get(2)?,
                relation_type: row.get(3)?,
                description: row.get(4)?,
                created_at: row.get(5)?,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    Ok(WikiEntryWithBlocks {
        entry: WikiEntry {
            updated_at: now,
            ..entry
        },
        blocks: created_blocks,
        relations,
    })
}

#[tauri::command]
pub fn delete_universe_entry(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // El universo puede estar en el archivo compartido de la saga: entonces
    // todas las novelas de la saga ven los mismos datos.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    // Blocks and relations are deleted via CASCADE
    conn.execute("DELETE FROM universe_entries WHERE id = ?1;", [&id])
        .map_err(|e| format!("Error eliminando entrada: {}", e))?;

    Ok(())
}

#[tauri::command]
pub fn create_universe_category(
    state: State<'_, AppState>,
    name: String,
    description: Option<String>,
    icon: Option<String>,
    color: Option<String>,
) -> Result<WikiCategory, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // El universo puede estar en el archivo compartido de la saga: entonces
    // todas las novelas de la saga ven los mismos datos.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    let id = Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();

    let sort_order: i32 = conn
        .query_row("SELECT COALESCE(MAX(sort_order), 0) + 1 FROM universe_categories;", [], |row| row.get(0))
        .unwrap_or(0);

    conn.execute(
        "INSERT INTO universe_categories (id, name, description, icon, color, sort_order, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8);",
        (&id, &name, &description, &icon, &color, sort_order, &now, &now),
    )
    .map_err(|e| format!("Error creando categoría: {}", e))?;

    Ok(WikiCategory {
        id,
        name,
        description,
        icon,
        color,
        sort_order: sort_order,
        created_at: now.clone(),
        updated_at: now,
    })
}

#[tauri::command]
pub fn update_universe_category(
    state: State<'_, AppState>,
    id: String,
    name: String,
    description: Option<String>,
    icon: Option<String>,
    color: Option<String>,
) -> Result<WikiCategory, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // El universo puede estar en el archivo compartido de la saga: entonces
    // todas las novelas de la saga ven los mismos datos.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    let now = chrono::Utc::now().to_rfc3339();

    conn.execute(
        "UPDATE universe_categories SET name = ?2, description = ?3, icon = ?4, color = ?5, updated_at = ?6 WHERE id = ?1;",
        (&id, &name, &description, &icon, &color, &now),
    )
    .map_err(|e| format!("Error actualizando categoría: {}", e))?;

    let mut stmt = conn
        .prepare("SELECT id, name, description, icon, color, sort_order, created_at, updated_at FROM universe_categories WHERE id = ?1;")
        .map_err(|e| e.to_string())?;

    stmt.query_row([&id], |row| {
        Ok(WikiCategory {
            id: row.get(0)?,
            name: row.get(1)?,
            description: row.get(2)?,
            icon: row.get(3)?,
            color: row.get(4)?,
            sort_order: row.get(5)?,
            created_at: row.get(6)?,
            updated_at: row.get(7)?,
        })
    })
    .map_err(|e| format!("Categoría no encontrada: {}", e))
}

#[tauri::command]
pub fn delete_universe_category(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // El universo puede estar en el archivo compartido de la saga: entonces
    // todas las novelas de la saga ven los mismos datos.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    // Entries are deleted via CASCADE
    conn.execute("DELETE FROM universe_categories WHERE id = ?1;", [&id])
        .map_err(|e| format!("Error eliminando categoría: {}", e))?;

    Ok(())
}

#[tauri::command]
pub fn create_universe_relation(
    state: State<'_, AppState>,
    source_entry_id: String,
    target_entry_id: String,
    relation_type: String,
    description: Option<String>,
) -> Result<WikiRelation, String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // El universo puede estar en el archivo compartido de la saga: entonces
    // todas las novelas de la saga ven los mismos datos.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    let id = Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();

    conn.execute(
        "INSERT INTO universe_relations (id, source_entry_id, target_entry_id, relation_type, description, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6);",
        (&id, &source_entry_id, &target_entry_id, &relation_type, &description, &now),
    )
    .map_err(|e| format!("Error creando relación: {}", e))?;

    Ok(WikiRelation {
        id,
        source_entry_id: source_entry_id,
        target_entry_id: target_entry_id,
        relation_type: relation_type,
        description,
        created_at: now,
    })
}

#[tauri::command]
pub fn delete_universe_relation(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let (db_guard, saga_guard) = state.conexiones()?;
    let novela = db_guard.as_ref().ok_or("No hay proyecto abierto")?;
    // El universo puede estar en el archivo compartido de la saga: entonces
    // todas las novelas de la saga ven los mismos datos.
    let conn = match saga_guard.as_ref() {
        Some(saga) => &saga.conn,
        None => novela,
    };

    conn.execute("DELETE FROM universe_relations WHERE id = ?1;", [&id])
        .map_err(|e| format!("Error eliminando relación: {}", e))?;

    Ok(())
}

// ─── Tab State Commands ─────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    /// El patron de `LIKE` escapa los comodines del usuario.
    #[test]
    fn el_patron_escapa_los_comodines() {
        assert_eq!(like_pattern("100%"), "%100\\%%");
        assert_eq!(like_pattern("a_b"), "%a\\_b%");
        assert_eq!(like_pattern("a\\b"), "%a\\\\b%");
        assert_eq!(like_pattern("Rurik"), "%rurik%");
    }

    /// Con `ESCAPE '\'` el `%` del usuario se busca como texto y no como
    /// comodin: sin el, la busqueda "%" devolveria todas las filas.
    #[test]
    fn los_comodines_no_pueden_desbordar_la_busqueda() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE entradas (nombre TEXT);
             INSERT INTO entradas VALUES ('100%');
             INSERT INTO entradas VALUES ('1000');",
        )
        .unwrap();

        let buscar = |patron: &str| -> Vec<String> {
            let mut stmt = conn
                .prepare("SELECT nombre FROM entradas WHERE LOWER(nombre) LIKE ?1 ESCAPE '\\';")
                .unwrap();
            let filas: Vec<String> = stmt
                .query_map([&patron.to_string()], |row| row.get(0))
                .unwrap()
                .filter_map(|r| r.ok())
                .collect();
            stmt.finalize().unwrap();
            filas
        };

        // Un "%" suelto ya no hace match con todo.
        assert_eq!(buscar(&like_pattern("%")), vec!["100%".to_string()]);

        // Y un "%" escrito como texto solo encuentra la fila que lo contiene.
        assert_eq!(buscar(&like_pattern("100%")), vec!["100%".to_string()]);
    }
}
