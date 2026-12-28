pub mod commands;
pub mod db;
pub mod models;
pub mod obd;

use commands::*;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let log_level = if cfg!(debug_assertions) {
        tracing::Level::DEBUG
    } else {
        tracing::Level::INFO
    };
    tracing_subscriber::fmt().with_max_level(log_level).init();

    // Mobile systems only expose their folders once the app is set up.
    #[cfg(not(mobile))]
    obd::dev_log::init_log_file();

    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // Auto-initialize the SQLite database at app startup
            let resource_dir = app
                .path()
                .resource_dir()
                .unwrap_or_else(|_| std::path::PathBuf::from("."));
            let app_data_dir = app
                .path()
                .app_data_dir()
                .map_err(|error| format!("Unable to resolve app data directory: {error}"))?;
            #[cfg(mobile)]
            {
                obd::vin_cache::set_data_dir(app_data_dir.clone());
                if let Ok(documents) = app.path().document_dir() {
                    commands::settings::set_exports_parent(documents);
                }
                obd::dev_log::init_log_file();
            }
            let user_db_path = app_data_dir.join("bricarobd-user.db");

            // Try multiple paths to find the DB
            let possible_paths = vec![
                app_data_dir.join(commands::catalog::CATALOG_FILE_NAME),
                resource_dir.join("data").join("bricarobd.db"),
                resource_dir.join("bricarobd.db"),
                std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                    .join("data")
                    .join("bricarobd.db"),
            ];

            let mut database_initialized = false;
            let mut last_database_error = None;
            for db_path in &possible_paths {
                if db_path.exists() {
                    match database::init_database_internal(db_path, &user_db_path) {
                        Ok(stats) => {
                            tracing::info!(
                                "Database auto-initialized: {:?} from {}",
                                stats,
                                db_path.display()
                            );
                            database_initialized = true;
                            break;
                        }
                        Err(e) => {
                            tracing::warn!("Failed to init DB from {}: {}", db_path.display(), e);
                            last_database_error = Some(e);
                        }
                    }
                }
            }

            if !database_initialized {
                let reason = last_database_error.unwrap_or_else(|| {
                    "operations database resource was not found in any expected location"
                        .to_string()
                });
                #[cfg(mobile)]
                tracing::info!("Catalog will be downloaded after mobile startup: {reason}");
                #[cfg(not(mobile))]
                return Err(std::io::Error::new(
                    std::io::ErrorKind::NotFound,
                    format!("BricarOBD cannot start: {reason}"),
                )
                .into());
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Connection
            connection::list_serial_ports,
            connection::connect_obd,
            connection_wifi_vin::connect_wifi,
            connection_wifi_vin::scan_wifi,
            connection::disconnect_obd,
            connection::connect_demo,
            connection::get_connection_status,
            connection_wifi_vin::set_manual_vin,
            connection::set_language,
            connection_wifi_vin::clear_vin_cache,
            connection_ble::scan_ble,
            connection_ble::connect_ble,
            // Dashboard
            dashboard::get_pid_data,
            dashboard::get_pid_data_extended,
            dashboard::reset_pid_blacklist,
            discover_vehicle_params,
            dashboard::get_battery_voltage,
            // DTC
            dtc::read_all_dtcs,
            dtc_clear::clear_dtcs,
            // ECU
            ecu::scan_ecus,
            ecu::read_did,
            ecu::get_monitors,
            mil::get_mil_status,
            ecu::check_anomalies,
            vehicle_info::get_vehicle_info_extended,
            // Advanced
            ecu::send_raw_command,
            // Diagnostic (Mode 06, Mode 02)
            commands::mode06::get_mode06_results,
            commands::diagnostic::get_freeze_frame,
            // Database (3.27M operations pre-built)
            catalog::get_catalog_status,
            catalog::download_catalog,
            database::get_database_stats,
            database::get_sessions_cmd,
            database::delete_session_cmd,
            database::save_session_cmd,
            // Settings + File export
            settings::get_settings,
            settings::save_settings,
            settings::get_dev_logs,
            settings::clear_dev_logs,
            settings::add_dev_logs_batch,
            settings::save_csv_file,
            settings::open_exports_folder,
            settings::open_log_folder,
        ])
        .run(tauri::generate_context!())
        .expect("error while running BricarOBD");
}
