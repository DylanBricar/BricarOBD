use super::connection_session::{close_if_lost, identify_vehicle, ConnectionAttempt};
use crate::models::{ConnectionStatus, PortInfo, VehicleInfo};
use crate::obd::Elm327Connection;
use std::sync::Mutex;
use tauri::command;

// Re-export helpers so Tauri generate_handler! can find them at connection::*
pub use super::connection_helpers::{
    clear_obd_cancel, is_obd_busy, is_obd_cancelled, is_private_ip, request_obd_cancel,
    set_obd_busy, OBDBusyGuard,
};
pub use super::connection_wifi_vin::{clear_vin_cache, connect_wifi, scan_wifi, set_manual_vin};

pub enum ConnectionMode {
    Disconnected,
    Demo,
    Real(Box<crate::obd::Elm327Connection>),
}

pub static CONNECTION: Mutex<ConnectionMode> = Mutex::new(ConnectionMode::Disconnected);
static CURRENT_LANG: Mutex<String> = Mutex::new(String::new());

/// Get the current language setting (default: "en")
pub fn get_lang() -> String {
    let lang = CURRENT_LANG.lock().unwrap_or_else(|e| e.into_inner());
    if lang.is_empty() {
        "en".to_string()
    } else {
        lang.clone()
    }
}

/// Create a bilingual error message
pub fn err_msg(fr: &str, en: &str) -> String {
    if get_lang() == "fr" {
        fr.to_string()
    } else {
        en.to_string()
    }
}

/// Set the current language from frontend
#[command]
pub fn set_language(lang: String) {
    let mut guard = CURRENT_LANG.lock().unwrap_or_else(|e| e.into_inner());
    *guard = lang;
}

pub fn is_demo() -> bool {
    matches!(
        *CONNECTION.lock().unwrap_or_else(|e| e.into_inner()),
        ConnectionMode::Demo
    )
}

pub fn is_connected() -> bool {
    !matches!(
        *CONNECTION.lock().unwrap_or_else(|e| e.into_inner()),
        ConnectionMode::Disconnected
    )
}

/// Execute a closure with the real Elm327Connection. Returns Err if not in Real mode.
pub fn with_real_connection<F, R>(f: F) -> Result<R, String>
where
    F: FnOnce(&mut Elm327Connection) -> Result<R, String>,
{
    let mut guard = CONNECTION.lock().unwrap_or_else(|e| e.into_inner());
    match *guard {
        ConnectionMode::Real(ref mut conn) => {
            let result = f(conn);
            if close_if_lost(&mut guard) {
                return Err(err_msg(
                    "Connexion à l'adaptateur perdue",
                    "Connection to the adapter lost",
                ));
            }
            result
        }
        ConnectionMode::Demo => Err(err_msg(
            "Mode démo — pas de connexion réelle",
            "Demo mode — no real connection",
        )),
        ConnectionMode::Disconnected => Err(err_msg("Non connecté", "Not connected")),
    }
}

/// List available serial ports
#[command]
pub fn list_serial_ports() -> Vec<PortInfo> {
    let ports = Elm327Connection::list_ports();
    crate::obd::dev_log::log_info(
        "connection",
        &format!(
            "Listed {} serial ports: {:?}",
            ports.len(),
            ports.iter().map(|p| &p.name).collect::<Vec<_>>()
        ),
    );
    ports
}

/// Connect to OBD adapter — auto-detect baud rate if baud_rate is 0
#[command]
pub async fn connect_obd(port: String, baud_rate: u32) -> Result<VehicleInfo, String> {
    let attempt = ConnectionAttempt::begin()?;

    let result: Result<(Elm327Connection, VehicleInfo), String> =
        tokio::task::spawn_blocking(move || {
            // If baud_rate is 0, try common rates; otherwise use the specified one
            let baud_rates = if baud_rate == 0 {
                vec![38400, 115200, 9600, 230400, 500000]
            } else {
                vec![baud_rate]
            };

            crate::obd::dev_log::log_info(
                "connection",
                &format!(
                    "Attempting connection to port {} with baud rates: {:?}",
                    port, baud_rates
                ),
            );

            let overall_start = std::time::Instant::now();
            let overall_timeout = std::time::Duration::from_secs(90);

            let mut last_error = String::new();
            for &baud in &baud_rates {
                if is_obd_cancelled() {
                    return Err(err_msg("Connexion annulée", "Connection cancelled"));
                }
                if overall_start.elapsed() > overall_timeout {
                    crate::obd::dev_log::log_error(
                        "connection",
                        "Connection attempt timed out after 90 seconds",
                    );
                    break;
                }

                let mut conn = Elm327Connection::new();
                crate::obd::dev_log::log_debug(
                    "connection",
                    &format!("Trying baud rate: {}", baud),
                );
                match conn.connect(&port, baud) {
                    Ok(()) => {
                        crate::obd::dev_log::log_info(
                            "connection",
                            &format!("Connected successfully at {} baud", baud),
                        );
                        tracing::info!("Connected at {} baud", baud);
                        let info = identify_vehicle(&mut conn);
                        return Ok((conn, info));
                    }
                    Err(e) => {
                        crate::obd::dev_log::log_warn(
                            "connection",
                            &format!("Baud {} failed: {}", baud, e),
                        );
                        tracing::debug!("Baud {} failed: {}", baud, e);
                        last_error = e;
                        continue;
                    }
                }
            }
            let diagnostic = if last_error.contains("Permission denied")
                || last_error.contains("Access denied")
                || last_error.contains("not found")
                || last_error.contains("No such file")
            {
                last_error.clone()
            } else if last_error.contains("All 4 connection strategies failed") {
                super::diagnostic::no_answer_error()
            } else {
                err_msg(
                    &format!("Connexion impossible : {last_error}"),
                    &format!("Connection failed: {last_error}"),
                )
            };
            crate::obd::dev_log::log_error("connection", &diagnostic);
            Err(diagnostic)
        })
        .await
        .map_err(|e| format!("Task error: {}", e))?;

    let (conn, info) = result?;
    attempt.establish(ConnectionMode::Real(Box::new(conn)))?;
    Ok(info)
}

/// Disconnect from OBD adapter
#[command]
pub async fn disconnect_obd() -> Result<(), String> {
    request_obd_cancel();
    let prev = {
        let mut guard = CONNECTION.lock().unwrap_or_else(|e| e.into_inner());
        std::mem::replace(&mut *guard, ConnectionMode::Disconnected)
    };
    if let ConnectionMode::Real(conn) = prev {
        tokio::task::spawn_blocking(move || {
            let mut c = conn;
            c.disconnect();
        })
        .await
        .ok();
    }
    crate::obd::dev_log::log_info("connection", "Disconnected from OBD adapter");

    // Clear PID history and fail counts to prevent stale data leaking into next session
    super::dashboard::clear_pid_history();

    Ok(())
}

/// Connect in demo mode
#[command]
pub fn connect_demo() -> Result<VehicleInfo, String> {
    ConnectionAttempt::begin()?.establish(ConnectionMode::Demo)?;
    crate::obd::dev_log::log_info("connection", "Demo mode activated");
    Ok(VehicleInfo {
        vin: "VF3LCBHZ6JS000000".to_string(),
        make: "Peugeot".to_string(),
        model: "207 (Demo)".to_string(),
        year: 2018,
        protocol: "ISO 15765-4 CAN (Simulated)".to_string(),
        elm_version: "Demo v1.0".to_string(),
    })
}

/// Get current connection status
#[command]
pub fn get_connection_status() -> ConnectionStatus {
    let guard = CONNECTION.lock().unwrap_or_else(|e| e.into_inner());
    match *guard {
        ConnectionMode::Disconnected => ConnectionStatus::Disconnected,
        ConnectionMode::Demo => ConnectionStatus::Demo,
        ConnectionMode::Real(_) => ConnectionStatus::Connected,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    static LANG_TEST_LOCK: Mutex<()> = Mutex::new(());

    #[test]
    fn test_get_lang_default() {
        let _guard = LANG_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        set_language(String::new());
        assert_eq!(get_lang(), "en");
    }

    #[test]
    fn test_get_lang_set_fr() {
        let _guard = LANG_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        set_language("fr".to_string());
        assert_eq!(get_lang(), "fr");
        set_language("en".to_string());
    }

    #[test]
    fn test_get_lang_set_en() {
        let _guard = LANG_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        set_language("en".to_string());
        assert_eq!(get_lang(), "en");
    }

    #[test]
    fn test_err_msg_english() {
        let _guard = LANG_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        set_language("en".to_string());
        assert_eq!(err_msg("Erreur", "Error"), "Error");
    }

    #[test]
    fn test_err_msg_french() {
        let _guard = LANG_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        set_language("fr".to_string());
        assert_eq!(err_msg("Erreur", "Error"), "Erreur");
        set_language("en".to_string());
    }
}
