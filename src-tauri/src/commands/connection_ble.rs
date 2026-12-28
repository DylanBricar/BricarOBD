#[cfg(feature = "mobile")]
use super::connection_session::identify_vehicle;
use super::connection_session::ConnectionAttempt;
use crate::models::VehicleInfo;
use tauri::command;

/// Scan for BLE ELM327 devices
#[command]
pub async fn scan_ble(timeout_ms: Option<u64>) -> Result<Vec<serde_json::Value>, String> {
    #[cfg(feature = "mobile")]
    {
        let timeout = timeout_ms.unwrap_or(5000);
        let devices = crate::obd::transport_ble::scan_ble_devices(timeout).await?;
        Ok(devices
            .into_iter()
            .map(|d| {
                serde_json::json!({
                    "name": d.name,
                    "address": d.address,
                })
            })
            .collect())
    }
    #[cfg(not(feature = "mobile"))]
    {
        let _ = timeout_ms;
        Err("BLE scanning is only available on mobile".to_string())
    }
}

/// Connect to an ELM327 adapter via Bluetooth BLE
#[command]
pub async fn connect_ble(device_name: String) -> Result<VehicleInfo, String> {
    let attempt = ConnectionAttempt::begin()?;

    crate::obd::dev_log::log_info("connection", &format!("BLE connect: {}", device_name));

    let result: Result<(crate::obd::Elm327Connection, VehicleInfo), String> =
        tokio::task::spawn_blocking(move || {
            #[cfg(feature = "mobile")]
            {
                let ble = crate::obd::transport::BleTransport::new(&device_name, 5000)?;
                crate::obd::dev_log::log_info(
                    "connection",
                    "BLE transport established, starting ELM327 init...",
                );

                let mut conn = crate::obd::Elm327Connection::new();
                conn.connect_transport(Box::new(ble))?;

                crate::obd::dev_log::log_info(
                    "connection",
                    &format!("BLE ELM327 connected: {}", conn.elm_version),
                );

                let info = identify_vehicle(&mut conn);
                Ok((conn, info))
            }
            #[cfg(not(feature = "mobile"))]
            {
                let _ = device_name;
                Err("BLE connection is only available on mobile".to_string())
            }
        })
        .await
        .map_err(|e| {
            crate::obd::dev_log::log_error("connection", &format!("BLE task error: {}", e));
            format!("Task error: {}", e)
        })?;

    let (conn, info) = result?;
    attempt.establish(super::connection::ConnectionMode::Real(Box::new(conn)))?;
    Ok(info)
}
