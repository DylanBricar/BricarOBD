use crate::commands::connection::{is_demo, with_real_connection};
use crate::models::MilStatus;
use crate::obd::{dev_log, DemoConnection};
use tauri::command;

/// Get MIL status from PID 01 byte A — indicates if check engine light is on
#[command]
pub async fn get_mil_status() -> Result<MilStatus, String> {
    tokio::task::spawn_blocking(move || {
        if is_demo() {
            dev_log::log_debug("mil", "Demo mode: returning simulated MIL status");
            return Ok(MilStatus {
                mil_on: true,
                dtc_count: DemoConnection::active_dtc_count(),
            });
        }

        let _guard = super::connection::OBDBusyGuard::acquire_with_wait(10)?;

        dev_log::log_info("mil", "Real mode: reading MIL status from Mode 01 PID 01");

        // Ensure headers are reset to broadcast
        with_real_connection(|conn| conn.reset_headers())?;

        let response = super::ecu::read_monitor_bytes()?;

        let byte_a = response[0];
        Ok(MilStatus {
            mil_on: byte_a & 0x80 != 0,
            dtc_count: byte_a & 0x7F,
        })
    })
    .await
    .map_err(|e| format!("Task error: {}", e))?
}
