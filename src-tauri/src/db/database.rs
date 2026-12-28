use rusqlite::{params, params_from_iter, Connection, OpenFlags};
use std::collections::HashMap;
use std::path::Path;
use tracing::info;

use crate::models::AppSettings;

/// Catalog names of a data identifier
#[derive(Debug, Clone, Default, PartialEq)]
pub struct DidNames {
    pub en: String,
    pub fr: String,
}

/// LIKE pattern for a literal text, with `\\` as the escape character
fn contains_pattern(text: &str) -> String {
    let escaped = text
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_");
    format!("%{escaped}%")
}

/// SQLite database for BricarOBD
/// Ships with a pre-built DB containing 3.17M operations, 90 vehicle profiles, 4866 ECUs
pub struct Database {
    catalog: Connection,
    user: Connection,
}

impl Database {
    /// Execute raw SQL batch (for transaction control: BEGIN, COMMIT, ROLLBACK)
    pub fn execute_batch(&self, sql: &str) -> Result<(), String> {
        self.user
            .execute_batch(sql)
            .map_err(|e| format!("SQL batch failed: {}", e))
    }

    /// Open pre-built database
    pub fn open(catalog_path: &Path, user_path: &Path) -> Result<Self, String> {
        let catalog = Connection::open_with_flags(
            catalog_path,
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )
        .map_err(|e| format!("Failed to open catalog database: {}", e))?;
        catalog
            .execute_batch(
                "PRAGMA query_only = ON;
                 PRAGMA cache_size = -32000;
                 PRAGMA temp_store = MEMORY;",
            )
            .map_err(|e| format!("Failed to configure catalog database: {}", e))?;

        if let Some(parent) = user_path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create user data directory: {}", e))?;
        }
        let user = Connection::open(user_path)
            .map_err(|e| format!("Failed to open user database: {}", e))?;
        user.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA busy_timeout = 5000;",
        )
        .map_err(|e| format!("Failed to configure user database: {}", e))?;

        // Create user tables if missing (operations/ecus are pre-built)
        if let Err(e) = user.execute_batch(
            "CREATE TABLE IF NOT EXISTS dtc_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, description TEXT,
                status TEXT NOT NULL, source TEXT, vehicle_vin TEXT,
                timestamp DATETIME DEFAULT CURRENT_TIMESTAMP, cleared BOOLEAN DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT, vehicle_vin TEXT, vehicle_make TEXT,
                vehicle_model TEXT, dtc_count INTEGER DEFAULT 0, notes TEXT, data TEXT,
                timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);",
        ) {
            tracing::error!("User tables creation failed: {}", e);
            return Err(format!("User tables creation failed: {}", e));
        }

        let db = Self { catalog, user };
        info!(
            "Catalog opened read-only: {}; user data: {}",
            catalog_path.display(),
            user_path.display()
        );
        Ok(db)
    }

    /// Get total operations count (cached after first call — pre-built DB is read-only)
    pub fn operations_count(&self) -> u64 {
        use std::sync::atomic::{AtomicU64, Ordering};
        static CACHED_OPS_COUNT: AtomicU64 = AtomicU64::new(0);
        static CACHED_INITIALIZED: std::sync::atomic::AtomicBool =
            std::sync::atomic::AtomicBool::new(false);

        if CACHED_INITIALIZED.load(Ordering::Relaxed) {
            return CACHED_OPS_COUNT.load(Ordering::Relaxed);
        }
        let count: i64 = self
            .catalog
            .query_row("SELECT COUNT(*) FROM operations", [], |r| r.get(0))
            .unwrap_or(0);
        let count = u64::try_from(count).unwrap_or(0);
        CACHED_OPS_COUNT.store(count, Ordering::Relaxed);
        CACHED_INITIALIZED.store(true, Ordering::Relaxed);
        count
    }

    /// Get database stats (operations count is cached; profiles/ecus are small tables)
    pub fn get_stats(&self) -> (u64, u64, u64) {
        let ops = self.operations_count();
        let profiles: i64 = self
            .catalog
            .query_row(
                "SELECT COUNT(DISTINCT profile_name) FROM vehicle_profiles",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let ecus: i64 = self
            .catalog
            .query_row("SELECT COUNT(*) FROM ecu_catalog", [], |r| r.get(0))
            .unwrap_or(0);
        (
            ops,
            u64::try_from(profiles).unwrap_or(0),
            u64::try_from(ecus).unwrap_or(0),
        )
    }

    // ==================== USER DATA ====================

    pub fn save_dtc(
        &self,
        code: &str,
        desc: &str,
        status: &str,
        source: &str,
        vin: &str,
    ) -> Result<(), String> {
        self.user
            .execute(
                "INSERT INTO dtc_history (code, description, status, source, vehicle_vin) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![code, desc, status, source, vin],
            )
            .map_err(|e| format!("Failed to save DTC: {}", e))?;
        Ok(())
    }

    pub fn save_session(
        &self,
        vin: &str,
        make: &str,
        model: &str,
        dtc_count: i32,
        notes: &str,
        data: &str,
    ) -> Result<i64, String> {
        self.user
            .execute(
                "INSERT INTO sessions (vehicle_vin, vehicle_make, vehicle_model, dtc_count, notes, data) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![vin, make, model, dtc_count, notes, data],
            )
            .map_err(|e| format!("Failed to save session: {}", e))?;
        Ok(self.user.last_insert_rowid())
    }

    pub fn get_settings(&self) -> AppSettings {
        let mut settings = AppSettings::default();
        if let Ok(lang) = self.get_setting("language") {
            settings.language = lang;
        }
        if let Ok(baud) = self.get_setting("default_baud_rate") {
            if let Ok(v) = baud.parse() {
                settings.default_baud_rate = v;
            }
        }
        if let Ok(theme) = self.get_setting("theme") {
            settings.theme = theme;
        }
        if let Ok(auto_connect) = self.get_setting("auto_connect") {
            settings.auto_connect = auto_connect.parse().unwrap_or(false);
        }
        settings
    }

    fn get_setting(&self, key: &str) -> Result<String, String> {
        self.user
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                params![key],
                |row| row.get(0),
            )
            .map_err(|e| format!("Setting '{}' not found: {}", key, e))
    }

    pub fn save_setting(&self, key: &str, value: &str) -> Result<(), String> {
        self.user
            .execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)",
                params![key, value],
            )
            .map_err(|e| format!("Failed to save setting: {}", e))?;
        Ok(())
    }

    pub fn save_settings_batch(&self, settings: Vec<(&str, &str)>) -> Result<(), String> {
        // Note: We use manual BEGIN/COMMIT because rusqlite's transaction() requires &mut self,
        // but this method only has &self (the Connection is behind a Mutex already).
        // ROLLBACK is handled explicitly on error.
        self.user
            .execute_batch("BEGIN")
            .map_err(|e| format!("Failed to begin: {}", e))?;
        for (key, value) in settings {
            if let Err(e) = self.user.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)",
                params![key, value],
            ) {
                let _ = self.user.execute_batch("ROLLBACK");
                return Err(format!("Failed to save '{}': {}", key, e));
            }
        }
        self.user
            .execute_batch("COMMIT")
            .map_err(|e| format!("Failed to commit: {}", e))?;
        Ok(())
    }

    // ==================== SESSIONS ====================

    pub fn get_sessions(&self) -> Result<Vec<serde_json::Value>, String> {
        let mut stmt = self
            .user
            .prepare(
                "SELECT id, vehicle_vin, vehicle_make, vehicle_model, dtc_count, notes, timestamp
             FROM sessions ORDER BY timestamp DESC LIMIT 100",
            )
            .map_err(|e| format!("Query failed: {}", e))?;

        let rows = stmt
            .query_map([], |row| {
                Ok(serde_json::json!({
                    "id": row.get::<_, i64>(0)?,
                    "vin": row.get::<_, String>(1).unwrap_or_default(),
                    "make": row.get::<_, String>(2).unwrap_or_default(),
                    "model": row.get::<_, String>(3).unwrap_or_default(),
                    "dtc_count": row.get::<_, i32>(4).unwrap_or(0),
                    "notes": row.get::<_, String>(5).unwrap_or_default(),
                    "timestamp": row.get::<_, String>(6).unwrap_or_default(),
                }))
            })
            .map_err(|e| format!("Query failed: {}", e))?;

        Ok(rows.filter_map(|r| r.ok()).collect())
    }

    pub fn delete_session(&self, id: i64) -> Result<(), String> {
        self.user
            .execute("DELETE FROM sessions WHERE id = ?1", params![id])
            .map_err(|e| format!("Failed to delete session: {}", e))?;
        Ok(())
    }

    /// Names of data identifiers (English, French) as known for this exact ECU:
    /// the same identifier means something else on another one.
    pub fn get_did_names(
        &self,
        dids: &[String],
        ecu_tx: &str,
        vehicle: &str,
    ) -> Result<HashMap<String, DidNames>, String> {
        if dids.is_empty() || vehicle.is_empty() {
            return Ok(HashMap::new());
        }
        let placeholders = vec!["?"; dids.len()].join(",");
        let sql = format!(
            "SELECT o.did, MIN(n.name), MIN(o.name_fr)
             FROM operations o
             JOIN names n ON o.name_id = n.id
             JOIN vehicles v ON o.vehicle_id = v.id AND v.name LIKE ? ESCAPE '\\'
             WHERE o.service = '22' AND o.op_type = 'read' AND o.ecu_tx = ?
               AND o.did IN ({placeholders})
             GROUP BY o.did
             HAVING COUNT(DISTINCT n.name) = 1"
        );
        let mut values = vec![contains_pattern(vehicle), ecu_tx.to_string()];
        values.extend(dids.iter().cloned());
        let mut statement = self
            .catalog
            .prepare(&sql)
            .map_err(|e| format!("Query failed: {e}"))?;
        let rows = statement
            .query_map(params_from_iter(values.iter()), |row| {
                let names = DidNames {
                    en: row.get::<_, Option<String>>(1)?.unwrap_or_default(),
                    fr: row.get::<_, Option<String>>(2)?.unwrap_or_default(),
                };
                Ok((row.get(0)?, names))
            })
            .map_err(|e| format!("Query failed: {e}"))?;
        rows.collect::<Result<_, _>>()
            .map_err(|e| format!("Query failed: {e}"))
    }
}

#[cfg(test)]
mod tests {
    use super::{contains_pattern, Database};
    use std::path::Path;

    #[test]
    fn catalog_is_read_only_and_user_data_is_persisted_separately() {
        let catalog_path = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("data")
            .join("bricarobd.db");
        assert!(catalog_path.exists(), "test catalog database is missing");

        let unique = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let test_dir = std::env::temp_dir().join(format!("bricarobd-db-test-{unique}"));
        let user_path = test_dir.join("user.db");

        {
            let database = Database::open(&catalog_path, &user_path).expect("open databases");
            database
                .save_setting("language", "fr")
                .expect("save user setting");
            assert_eq!(database.get_setting("language").as_deref(), Ok("fr"));
            let query_only: i64 = database
                .catalog
                .query_row("PRAGMA query_only", [], |row| row.get(0))
                .expect("read catalog mode");
            assert_eq!(query_only, 1);
        }

        assert!(user_path.exists());
        std::fs::remove_dir_all(&test_dir).expect("remove isolated test database");
    }

    #[test]
    fn identifier_names_come_from_the_same_ecu_only() {
        let catalog_path = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("data")
            .join("bricarobd.db");
        let test_dir = std::env::temp_dir().join(format!("bricarobd-did-{}", std::process::id()));
        let database =
            Database::open(&catalog_path, &test_dir.join("user.db")).expect("open databases");
        let dids = ["2282".to_string()];

        let body = database
            .get_did_names(&dids, "752", "Peugeot")
            .expect("query");
        assert!(body["2282"].en.contains("Service Threshold"));
        let engine = database
            .get_did_names(&dids, "7E0", "Peugeot")
            .expect("query");
        assert!(engine.is_empty());

        drop(database);
        std::fs::remove_dir_all(&test_dir).expect("remove isolated test database");
    }

    #[test]
    fn like_wildcards_are_matched_literally() {
        assert_eq!(contains_pattern(r"a%b_c\d"), r"%a\%b\_c\\d%");
    }
}
