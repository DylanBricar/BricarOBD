//! Life cycle of the single adapter connection: one attempt at a time, never
//! replacing an open connection, and ended as soon as the link is lost.

use super::connection::{err_msg, ConnectionMode, CONNECTION};
use super::connection_helpers::{clear_obd_cancel, is_obd_cancelled};
use crate::models::VehicleInfo;
use crate::obd::{dev_log, Elm327Connection};
use std::sync::atomic::{AtomicBool, Ordering};

static CONNECTING: AtomicBool = AtomicBool::new(false);

/// Reserved right to open the connection; released on drop
pub(super) struct ConnectionAttempt(());

impl ConnectionAttempt {
    pub fn begin() -> Result<Self, String> {
        if CONNECTING.swap(true, Ordering::SeqCst) {
            return Err(err_msg(
                "Une connexion est déjà en cours",
                "A connection is already in progress",
            ));
        }
        let attempt = Self(());
        let guard = CONNECTION.lock().unwrap_or_else(|e| e.into_inner());
        if !matches!(*guard, ConnectionMode::Disconnected) {
            return Err(err_msg("Déjà connecté", "Already connected"));
        }
        clear_obd_cancel();
        Ok(attempt)
    }

    /// Install the connection, unless the user cancelled while it was opening
    pub fn establish(self, mode: ConnectionMode) -> Result<(), String> {
        // Values of the previous vehicle must not appear in this session.
        super::dashboard::clear_pid_history();
        super::dashboard_discovery::reset_discovered_params_inner();
        let mut guard = CONNECTION.lock().unwrap_or_else(|e| e.into_inner());
        if is_obd_cancelled() {
            if let ConnectionMode::Real(mut conn) = mode {
                conn.disconnect();
            }
            return Err(err_msg("Connexion annulée", "Connection cancelled"));
        }
        *guard = mode;
        Ok(())
    }
}

impl Drop for ConnectionAttempt {
    fn drop(&mut self) {
        CONNECTING.store(false, Ordering::SeqCst);
    }
}

/// Read the VIN and describe the vehicle behind a new connection
pub(super) fn identify_vehicle(conn: &mut Elm327Connection) -> VehicleInfo {
    let response = conn.send_command("0902").unwrap_or_default();
    let vin = super::vin_parser::parse_vin_response(&response);
    let decoded = crate::obd::vin::decode_vin(&vin);
    dev_log::log_info(
        "connection",
        &format!("Vehicle: make {}, year {}", decoded.make, decoded.year),
    );
    conn.vin = decoded.vin.clone();
    VehicleInfo {
        vin: decoded.vin,
        make: decoded.make,
        model: String::new(),
        year: decoded.year,
        protocol: conn.protocol.clone(),
        elm_version: conn.elm_version.clone(),
    }
}

/// End the session when the adapter is gone, so no screen keeps old values
pub(super) fn close_if_lost(mode: &mut ConnectionMode) -> bool {
    let lost = matches!(mode, ConnectionMode::Real(conn) if conn.is_link_lost());
    if lost {
        dev_log::log_error("connection", "Adapter connection lost");
        if let ConnectionMode::Real(mut conn) =
            std::mem::replace(mode, ConnectionMode::Disconnected)
        {
            conn.disconnect();
        }
    }
    lost
}
