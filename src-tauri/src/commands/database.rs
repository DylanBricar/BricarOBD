use std::sync::Mutex;
use tauri::command;

use crate::db::Database;

static DB: Mutex<Option<Database>> = Mutex::new(None);

pub fn is_database_initialized() -> bool {
    DB.lock()
        .unwrap_or_else(|error| error.into_inner())
        .is_some()
}

pub fn database_stats() -> Option<(u64, u64, u64)> {
    DB.lock()
        .unwrap_or_else(|error| error.into_inner())
        .as_ref()
        .map(Database::get_stats)
}

pub fn with_db<F, R>(f: F) -> Result<R, String>
where
    F: FnOnce(&Database) -> Result<R, String>,
{
    let guard = DB.lock().unwrap_or_else(|e| e.into_inner());
    let db = guard.as_ref().ok_or("Database not initialized")?;
    f(db)
}

/// Internal init (called from setup, not from frontend)
pub fn init_database_internal(
    catalog_path: &std::path::Path,
    user_path: &std::path::Path,
) -> Result<(u64, u64, u64), String> {
    crate::obd::dev_log::log_info(
        "db",
        &format!(
            "Initializing catalog database from path: {:?}",
            catalog_path
        ),
    );
    let db = Database::open(catalog_path, user_path)?;
    let stats = db.get_stats();
    if stats.0 < 3_000_000 || stats.1 < 80 || stats.2 < 4_000 {
        return Err(format!(
            "Operations database is incomplete: {} operations, {} profiles, {} ECUs",
            stats.0, stats.1, stats.2
        ));
    }
    crate::obd::dev_log::log_info(
        "db",
        &format!(
            "Database stats — Operations: {}, Profiles: {}, ECUs: {}",
            stats.0, stats.1, stats.2
        ),
    );
    let mut guard = DB.lock().unwrap_or_else(|e| e.into_inner());
    *guard = Some(db);
    Ok(stats)
}

/// Get database stats
#[command]
pub fn get_database_stats() -> Result<serde_json::Value, String> {
    with_db(|db| {
        let (ops, profiles, ecus) = db.get_stats();
        crate::obd::dev_log::log_debug(
            "db",
            &format!(
                "Stats requested — Operations: {}, Profiles: {}, ECUs: {}",
                ops, profiles, ecus
            ),
        );
        Ok(serde_json::json!({ "operations": ops, "profiles": profiles, "ecus": ecus }))
    })
}

/// Get all sessions
#[command]
pub fn get_sessions_cmd() -> Result<Vec<serde_json::Value>, String> {
    crate::obd::dev_log::log_debug("db", "get_sessions_cmd");
    with_db(|db| db.get_sessions())
}

/// Delete a session
#[command]
pub fn delete_session_cmd(id: i64) -> Result<(), String> {
    crate::obd::dev_log::log_info("db", &format!("delete_session_cmd: id={}", id));
    with_db(|db| db.delete_session(id))
}

/// Save a session
#[command]
pub fn save_session_cmd(
    vin: String,
    make: String,
    model: String,
    dtc_count: i32,
    notes: String,
    data: String,
) -> Result<i64, String> {
    if vin.len() > 17
        || make.len() > 100
        || model.len() > 100
        || notes.len() > 64 * 1024
        || data.len() > 5 * 1024 * 1024
    {
        return Err("Session data exceeds allowed limits".to_string());
    }
    crate::obd::dev_log::log_info(
        "db",
        &format!(
            "save_session_cmd: vin='{}', make='{}', model='{}', dtc_count={}",
            crate::obd::vin::mask_vin(&vin),
            make,
            model,
            dtc_count
        ),
    );
    with_db(|db| db.save_session(&vin, &make, &model, dtc_count, &notes, &data))
}
