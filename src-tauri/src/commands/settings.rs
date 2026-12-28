use crate::models::AppSettings;
use crate::obd::dev_log;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use tauri::command;

/// Get application settings
#[command]
pub fn get_settings() -> AppSettings {
    dev_log::log_debug("settings", "Getting application settings");
    super::database::with_db(|db| Ok(db.get_settings())).unwrap_or_default()
}

/// Save application settings
#[command]
pub fn save_settings(settings: AppSettings) -> Result<(), String> {
    super::database::with_db(|db| {
        db.save_settings_batch(vec![
            ("language", &settings.language),
            ("default_baud_rate", &settings.default_baud_rate.to_string()),
            ("theme", &settings.theme),
            ("auto_connect", &settings.auto_connect.to_string()),
        ])
    })?;
    dev_log::log_info(
        "settings",
        &format!(
            "Settings saved: lang={}, baud={}, theme={}, auto_connect={}",
            settings.language, settings.default_baud_rate, settings.theme, settings.auto_connect
        ),
    );
    Ok(())
}

/// Save CSV content to file on disk, returns the full path
#[command]
pub fn save_csv_file(filename: String, content: String) -> Result<String, String> {
    const MAX_CSV_SIZE: usize = 25 * 1024 * 1024;
    if content.len() > MAX_CSV_SIZE {
        return Err(crate::commands::connection::err_msg(
            "Export trop volumineux (max 25 Mo)",
            "Export too large (max 25 MB)",
        ));
    }
    // Sanitize filename - only allow safe characters
    let safe_name: String = filename
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == '_' || *c == '-' || *c == '.')
        .collect();
    if safe_name.is_empty() || safe_name.contains("..") {
        dev_log::log_warn("settings", "Invalid filename: sanitization failed");
        return Err(crate::commands::connection::err_msg(
            "Nom de fichier invalide",
            "Invalid filename",
        ));
    }
    if !safe_name.ends_with(".csv") {
        dev_log::log_warn(
            "settings",
            &format!("Rejected non-CSV filename: {}", safe_name),
        );
        return Err(crate::commands::connection::err_msg(
            "Le fichier doit se terminer par .csv",
            "Filename must end with .csv",
        ));
    }

    let dir = exports_dir()?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("Cannot create dir: {}", e))?;
    // The name holds no separator, so the file stays in the exports folder.
    let path = write_new_file(&dir, &safe_name, &content)
        .map_err(|e| format!("Cannot write file: {}", e))?;

    let full_path = path.to_string_lossy().to_string();
    dev_log::log_info(
        "settings",
        &format!("CSV saved: {} (size: {} bytes)", full_path, content.len()),
    );
    Ok(full_path)
}

/// Open the exports folder in file manager
#[command]
pub fn open_exports_folder() -> Result<(), String> {
    let dir = exports_dir()?;
    std::fs::create_dir_all(&dir).ok();
    dev_log::log_info(
        "settings",
        &format!("Opening exports folder: {}", dir.to_string_lossy()),
    );

    #[cfg(target_os = "macos")]
    std::process::Command::new("open").arg(&dir).spawn().ok();

    #[cfg(target_os = "windows")]
    std::process::Command::new("explorer")
        .arg(&dir)
        .spawn()
        .ok();

    #[cfg(target_os = "linux")]
    std::process::Command::new("xdg-open")
        .arg(&dir)
        .spawn()
        .ok();

    Ok(())
}

/// Get dev console logs — NO logging here to avoid infinite loop
#[command]
pub fn get_dev_logs(since_index: Option<u64>) -> dev_log::LogPage {
    dev_log::get_logs_since(since_index.unwrap_or(0))
}

/// Clear dev logs
#[command]
pub fn clear_dev_logs() {
    dev_log::log_info("settings", "Clearing all dev logs");
    crate::obd::dev_log::clear_logs();
}

/// Batch-add frontend log entries to the dev console
#[derive(serde::Deserialize)]
pub struct BatchLogEntry {
    pub level: String,
    pub source: String,
    pub message: String,
}

#[command]
pub fn add_dev_logs_batch(logs: Vec<BatchLogEntry>) {
    for entry in logs.into_iter().take(500) {
        let source: String = entry.source.chars().take(64).collect();
        let message: String = entry.message.chars().take(512).collect();
        match entry.level.to_lowercase().as_str() {
            "debug" => dev_log::log_debug(&source, &message),
            "warn" => dev_log::log_warn(&source, &message),
            "error" => dev_log::log_error(&source, &message),
            _ => dev_log::log_info(&source, &message),
        }
    }
}

static EXPORTS_PARENT: OnceLock<PathBuf> = OnceLock::new();

/// Mobile systems have no home folder: the app gives its documents folder
pub fn set_exports_parent(path: PathBuf) {
    let _ = EXPORTS_PARENT.set(path);
}

fn exports_dir() -> Result<PathBuf, String> {
    EXPORTS_PARENT
        .get()
        .cloned()
        .or_else(dirs_next)
        .map(|parent| parent.join("BricarOBD_Exports"))
        .ok_or_else(|| {
            crate::commands::connection::err_msg(
                "Dossier d'export introuvable",
                "Cannot find the export folder",
            )
        })
}

/// Create the export without following a link or replacing an earlier export
fn write_new_file(dir: &Path, name: &str, content: &str) -> std::io::Result<PathBuf> {
    let stem = name.strip_suffix(".csv").unwrap_or(name);
    for attempt in 1..=MAX_NAME_ATTEMPTS {
        let path = if attempt == 1 {
            dir.join(name)
        } else {
            dir.join(format!("{stem}_{attempt}.csv"))
        };
        match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
        {
            Ok(mut file) => {
                // The byte order mark lets Excel recognize UTF-8.
                file.write_all("\u{FEFF}".as_bytes())?;
                file.write_all(content.as_bytes())?;
                return Ok(path);
            }
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(error) => return Err(error),
        }
    }
    Err(std::io::ErrorKind::AlreadyExists.into())
}

const MAX_NAME_ATTEMPTS: u32 = 100;

fn dirs_next() -> Option<PathBuf> {
    // Try Desktop first, fallback to home
    if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
        let desktop = home.join("Desktop");
        if desktop.exists() {
            return Some(desktop);
        }
        return Some(home);
    }
    // Windows
    if let Some(profile) = std::env::var_os("USERPROFILE").map(PathBuf::from) {
        let desktop = profile.join("Desktop");
        if desktop.exists() {
            return Some(desktop);
        }
        return Some(profile);
    }
    None
}

/// Open the logs folder in file manager
#[command]
pub fn open_log_folder() -> Result<(), String> {
    let log_dir = crate::obd::dev_log::get_log_dir_path()
        .ok_or_else(|| "Cannot get log directory".to_string())?;

    dev_log::log_info(
        "settings",
        &format!("Opening logs folder: {}", log_dir.to_string_lossy()),
    );

    #[cfg(target_os = "macos")]
    std::process::Command::new("open")
        .arg(&log_dir)
        .spawn()
        .map_err(|e| format!("Failed to open folder: {}", e))?;

    #[cfg(target_os = "windows")]
    std::process::Command::new("explorer")
        .arg(&log_dir)
        .spawn()
        .map_err(|e| format!("Failed to open folder: {}", e))?;

    #[cfg(target_os = "linux")]
    std::process::Command::new("xdg-open")
        .arg(&log_dir)
        .spawn()
        .map_err(|e| format!("Failed to open folder: {}", e))?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_export_never_replaces_an_existing_file() {
        let dir = std::env::temp_dir().join(format!("bricarobd-export-{}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("create test directory");

        let first = write_new_file(&dir, "codes.csv", "first").expect("first export");
        let second = write_new_file(&dir, "codes.csv", "second").expect("second export");

        assert_eq!(second, dir.join("codes_2.csv"));
        assert_eq!(
            std::fs::read_to_string(first).expect("read export"),
            "\u{FEFF}first"
        );
        std::fs::remove_dir_all(&dir).expect("remove test directory");
    }

    #[test]
    fn unsafe_export_names_are_refused() {
        for name in ["", "..", "../codes", "codes.txt", "a..csv"] {
            assert!(
                save_csv_file(name.to_string(), String::new()).is_err(),
                "{name}"
            );
        }
    }
}
