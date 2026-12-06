//! Universo: entradas, categorias, relaciones y busqueda.

use super::*;

#[tauri::command]
pub fn get_universe_data(state: State<'_, AppState>) -> Result<Vec<UniverseCategory>, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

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
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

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
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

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
        .prepare("SELECT id, name_es, name_en, icon, color FROM universe_entry_types;")
        .map_err(|e| e.to_string())?;

    let entry_types: Vec<WikiEntryType> = type_stmt
        .query_map([], |row| {
            Ok(WikiEntryType {
                id: row.get(0)?,
                name_es: row.get(1)?,
                name_en: row.get(2)?,
                icon: row.get(3)?,
                color: row.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    // Get entries
    let mut entry_stmt = conn
        .prepare("SELECT id, category_id, entry_type, name, brief_description, icon, cover_image_id, layout, is_featured, tags, metadata, created_at, updated_at FROM universe_entries ORDER BY name ASC;")
        .map_err(|e| e.to_string())?;

    let entries: Vec<WikiEntry> = entry_stmt
        .query_map([], |row| {
            let tags_str: Option<String> = row.get(9)?;
            let tags: Vec<String> = tags_str
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or_default();
            let metadata_str: Option<String> = row.get(10)?;
            let metadata: serde_json::Value = metadata_str
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or(serde_json::Value::Null);

            Ok(WikiEntry {
                id: row.get(0)?,
                category_id: row.get(1)?,
                entry_type: row.get(2)?,
                name: row.get(3)?,
                brief_description: row.get(4)?,
                icon: row.get(5)?,
                cover_image_id: row.get(6)?,
                layout: row.get(7)?,
                is_featured: row.get(8)?,
                tags,
                metadata,
                created_at: row.get(11)?,
                updated_at: row.get(12)?,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    // Get blocks
    let mut block_stmt = conn
        .prepare("SELECT id, entry_id, column_index, block_order, block_type, content, created_at, updated_at FROM universe_blocks ORDER BY block_order ASC;")
        .map_err(|e| e.to_string())?;

    let blocks: Vec<WikiBlock> = block_stmt
        .query_map([], |row| {
            let content_str: String = row.get(5)?;
            let content: serde_json::Value = serde_json::from_str(&content_str)
                .unwrap_or(serde_json::Value::Null);

            Ok(WikiBlock {
                id: row.get(0)?,
                entry_id: row.get(1)?,
                column_index: row.get(2)?,
                block_order: row.get(3)?,
                block_type: row.get(4)?,
                content,
                created_at: row.get(6)?,
                updated_at: row.get(7)?,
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
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    let now = chrono::Utc::now().to_rfc3339();
    let tags_json = serde_json::to_string(&entry.tags).unwrap_or_else(|_| "[]".to_string());
    let metadata_json = serde_json::to_string(&entry.metadata).unwrap_or_else(|_| "{}".to_string());

    conn.execute(
        "INSERT INTO universe_entries (id, category_id, entry_type, name, brief_description, icon, cover_image_id, layout, is_featured, tags, metadata, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13);",
        (
            &entry.id,
            &entry.category_id,
            &entry.entry_type,
            &entry.name,
            &entry.brief_description,
            &entry.icon,
            &entry.cover_image_id,
            &entry.layout,
            entry.is_featured,
            &tags_json,
            &metadata_json,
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
            "INSERT INTO universe_blocks (id, entry_id, column_index, block_order, block_type, content, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8);",
            (
                &block.id,
                &entry.id,
                block.column_index,
                block.block_order,
                &block.block_type,
                &content_json,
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
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    let now = chrono::Utc::now().to_rfc3339();
    let tags_json = serde_json::to_string(&entry.tags).unwrap_or_else(|_| "[]".to_string());
    let metadata_json = serde_json::to_string(&entry.metadata).unwrap_or_else(|_| "{}".to_string());

    conn.execute(
        "UPDATE universe_entries SET category_id = ?2, entry_type = ?3, name = ?4, brief_description = ?5, icon = ?6, cover_image_id = ?7, layout = ?8, is_featured = ?9, tags = ?10, metadata = ?11, updated_at = ?12 WHERE id = ?1;",
        (
            &entry.id,
            &entry.category_id,
            &entry.entry_type,
            &entry.name,
            &entry.brief_description,
            &entry.icon,
            &entry.cover_image_id,
            &entry.layout,
            entry.is_featured,
            &tags_json,
            &metadata_json,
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
            "INSERT INTO universe_blocks (id, entry_id, column_index, block_order, block_type, content, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8);",
            (
                &block.id,
                &entry.id,
                block.column_index,
                block.block_order,
                &block.block_type,
                &content_json,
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
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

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
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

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
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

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
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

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
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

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
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    conn.execute("DELETE FROM universe_relations WHERE id = ?1;", [&id])
        .map_err(|e| format!("Error eliminando relación: {}", e))?;

    Ok(())
}

// ─── Asset Commands ─────────────────────────────────────────────────────────────

#[tauri::command]
pub fn search_universe(state: State<'_, AppState>, query: String) -> Result<Vec<WikiEntry>, String> {
    let db_guard = state.db.lock().map_err(|_| "Error bloqueando estado")?;
    let conn = db_guard.as_ref().ok_or("No hay proyecto abierto")?;

    if query.trim().is_empty() {
        return Ok(vec![]);
    }

    let search_pattern = format!("%{}%", query.to_lowercase());

    let mut stmt = conn
        .prepare(
            "SELECT DISTINCT e.id, e.category_id, e.entry_type, e.name, e.brief_description, e.icon, e.cover_image_id, e.layout, e.is_featured, e.tags, e.metadata, e.created_at, e.updated_at
             FROM universe_entries e
             LEFT JOIN universe_blocks b ON e.id = b.entry_id
             WHERE LOWER(e.name) LIKE ?1 OR LOWER(e.brief_description) LIKE ?1 OR LOWER(b.content) LIKE ?1
             ORDER BY e.name ASC
             LIMIT 50;",
        )
        .map_err(|e| e.to_string())?;

    let entries: Vec<WikiEntry> = stmt
        .query_map([&search_pattern], |row| {
            let tags_str: Option<String> = row.get(9)?;
            let tags: Vec<String> = tags_str
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or_default();
            let metadata_str: Option<String> = row.get(10)?;
            let metadata: serde_json::Value = metadata_str
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or(serde_json::Value::Null);

            Ok(WikiEntry {
                id: row.get(0)?,
                category_id: row.get(1)?,
                entry_type: row.get(2)?,
                name: row.get(3)?,
                brief_description: row.get(4)?,
                icon: row.get(5)?,
                cover_image_id: row.get(6)?,
                layout: row.get(7)?,
                is_featured: row.get(8)?,
                tags,
                metadata,
                created_at: row.get(11)?,
                updated_at: row.get(12)?,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    Ok(entries)
}

// ─── Tab State Commands ─────────────────────────────────────────────────────────
