use crate::commands::connection::{err_msg, is_demo, with_real_connection};
use crate::commands::dtc::{read_dtc_mode_with_retry, DtcModeRead};
use crate::commands::OBDBusyGuard;
use crate::models::DtcStatus;
use crate::obd::{dev_log, frames, Elm327Connection};
use std::time::Duration;
use tauri::command;

/// Check if current protocol supports UDS (CAN: 6,7,8,9,A,B,C — KWP: 4,5)
fn is_uds_capable_protocol() -> bool {
    with_real_connection(|conn| {
        let proto = conn.protocol_num.as_str();
        Ok(matches!(
            proto,
            "4" | "5" | "6" | "7" | "8" | "9" | "A" | "B" | "C"
        ))
    })
    .unwrap_or(false)
}

/// Why a clear request did not succeed
#[derive(Debug, Clone, PartialEq)]
enum ClearFailure {
    /// The ECU accepted the request and is still erasing
    Pending,
    /// The ECU refuses in this state, e.g. engine running: do not insist
    ConditionsNotMet(String),
    NoAnswer,
    Refused(String),
}

const NRC_CONDITIONS_NOT_CORRECT: u8 = 0x22;
const NRC_RESPONSE_PENDING: u8 = 0x78;

impl From<String> for ClearFailure {
    fn from(message: String) -> Self {
        Self::Refused(message)
    }
}

fn refusal(code: u8) -> ClearFailure {
    let (fr, en) = match code {
        NRC_RESPONSE_PENDING => return ClearFailure::Pending,
        NRC_CONDITIONS_NOT_CORRECT => {
            return ClearFailure::ConditionsNotMet(err_msg(
                "Le calculateur refuse l'effacement : mettez le contact, moteur arrêté, puis réessayez",
                "The ECU refused to clear the codes: switch the ignition on with the engine off, then try again",
            ))
        }
        0x11 | 0x12 => (
            "Ce calculateur ne permet pas l'effacement".to_string(),
            "This ECU does not support clearing codes".to_string(),
        ),
        0x31 => ("Demande hors plage".to_string(), "Request out of range".to_string()),
        0x33 | 0x35 | 0x36 | 0x37 => (
            "Le calculateur exige un accès sécurisé, non pris en charge par BricarOBD".to_string(),
            "The ECU requires security access, which BricarOBD does not support".to_string(),
        ),
        0x72 => (
            "Erreur de programmation : coupez puis remettez le contact et réessayez".to_string(),
            "Programming failure: switch the ignition off and on, then try again".to_string(),
        ),
        _ => (
            format!("Le calculateur a refusé l'effacement (code 0x{code:02X})"),
            format!("The ECU refused to clear the codes (code 0x{code:02X})"),
        ),
    };
    ClearFailure::Refused(err_msg(&fr, &en))
}

/// Interpret the answer to `service`. One ECU that confirms is enough: the
/// codes are read again afterwards, which shows what the others kept.
fn parse_clear_response(response: &str, service: u8) -> Result<(), ClearFailure> {
    if !frames::assemble(response, &[service + 0x40]).is_empty() {
        return Ok(());
    }
    let codes = frames::negative_response_codes(response, service);
    if codes.contains(&NRC_CONDITIONS_NOT_CORRECT) {
        return Err(refusal(NRC_CONDITIONS_NOT_CORRECT));
    }
    // A pending ECU sends its final decision last.
    match codes.last() {
        Some(&code) => Err(refusal(code)),
        None if response.is_empty() || response.contains("NO DATA") => Err(ClearFailure::NoAnswer),
        None => Err(ClearFailure::Refused(format!(
            "Unexpected response: {response}"
        ))),
    }
}

fn send_clear(
    conn: &mut Elm327Connection,
    service: u8,
    command: &str,
    timeout_ms: u64,
) -> Result<(), ClearFailure> {
    let response = conn.send_command_timeout(command, timeout_ms)?;
    parse_clear_response(&response, service)
}

/// Result shown to the user, from the codes read again after the clear
fn verification_result(read: &Result<DtcModeRead, String>) -> &'static str {
    match read {
        Ok(read) if !read.dtcs.is_empty() => "PARTIAL",
        Ok(read) if read.complete => "OK",
        _ => "UNVERIFIED",
    }
}

fn attempt_clear() -> Result<(), ClearFailure> {
    type Strategy = (&'static str, bool, fn() -> Result<(), ClearFailure>);
    // UDS services and sessions only exist on CAN and KWP
    let strategies: [Strategy; 4] = [
        ("Mode 04", false, clear_with_mode04),
        ("UDS 0x14 per ECU", true, clear_with_uds),
        (
            "Mode 04 in extended session",
            true,
            clear_mode04_extended_session,
        ),
        ("Mode 04 after recovery", false, clear_mode04_with_recovery),
    ];
    let uds_capable = is_uds_capable_protocol();
    let mut last_failure = ClearFailure::NoAnswer;
    for (name, needs_uds, strategy) in strategies {
        if needs_uds && !uds_capable {
            continue;
        }
        dev_log::log_info("dtc", &format!("Clear strategy: {name}"));
        match strategy() {
            Ok(()) => return Ok(()),
            Err(failure) => {
                dev_log::log_warn("dtc", &format!("{name} failed: {failure:?}"));
                let is_final = matches!(
                    failure,
                    ClearFailure::Pending | ClearFailure::ConditionsNotMet(_)
                );
                if failure != ClearFailure::NoAnswer {
                    last_failure = failure;
                }
                if is_final {
                    break;
                }
            }
        }
    }
    Err(last_failure)
}

fn clear_and_verify() -> Result<String, String> {
    let outcome = attempt_clear();

    // Always clean up: return to default session + broadcast headers
    let _ = with_real_connection(|conn| {
        let _ = conn.send_command_timeout("10 01", 2000);
        conn.reset_headers()
    });

    let still_erasing = match outcome {
        Ok(()) => false,
        Err(ClearFailure::Pending) => true,
        Err(ClearFailure::NoAnswer) => return Err(super::diagnostic::no_answer_error()),
        Err(ClearFailure::ConditionsNotMet(message) | ClearFailure::Refused(message)) => {
            return Err(message)
        }
    };
    // Never send the request again while the ECU is erasing: read the codes instead.
    std::thread::sleep(if still_erasing {
        Duration::from_secs(5)
    } else {
        Duration::from_millis(500)
    });
    let read = read_dtc_mode_with_retry("03", DtcStatus::Active, "OBD Mode 03", "en");
    let result = verification_result(&read);
    dev_log::log_info("dtc", &format!("Clear verification: {result}"));
    Ok(result.to_string())
}

/// Clear all DTCs — Mode 04 (OBD-II) + UDS 0x14 per ECU (with safety check)
/// Uses 3 strategies to maximize compatibility across all vehicle types:
/// 1. Standard Mode 04 broadcast (works on most OBD-II vehicles)
/// 2. UDS 0x14 FFFFFF per ECU with extended session (European cars, multi-ECU)
/// 3. Mode 04 with extended diagnostic session (vehicles that need session switch)
#[command]
pub async fn clear_dtcs(confirmed: Option<bool>) -> Result<String, String> {
    let risk = crate::obd::safety::SafetyGuard::check_command("04");
    dev_log::log_info("dtc", &format!("Clear DTCs safety check: {:?}", risk));
    if risk == crate::models::RiskLevel::Blocked {
        dev_log::log_warn("dtc", "Clear DTCs blocked by safety guard");
        return Err(err_msg(
            "BLOQUÉ — commande bloquée par la sécurité",
            "BLOCKED — command blocked by safety system",
        ));
    }

    if risk == crate::models::RiskLevel::Caution && confirmed != Some(true) {
        dev_log::log_info("dtc", "Clear DTCs requires confirmation");
        return Err("CONFIRM_REQUIRED".to_string());
    }

    if is_demo() {
        dev_log::log_info("dtc", "Demo mode: DTCs clear simulated");
        return Ok("OK".to_string());
    }

    tokio::task::spawn_blocking(move || {
        let _guard = OBDBusyGuard::try_acquire()?;
        clear_and_verify()
    })
    .await
    .map_err(|e| format!("Task error: {}", e))?
}

/// Strategy 1: Standard OBD-II Mode 04 broadcast clear
fn clear_with_mode04() -> Result<(), ClearFailure> {
    on_connection(|conn| {
        // Ensure we're in broadcast mode with a clean state
        let _ = conn.reset_headers();
        conn.tester_present();
        std::thread::sleep(Duration::from_millis(100));
        // 10s timeout: some ECU (especially on KWP/ISO) need time to process clear
        send_clear(conn, 0x04, "04", 10_000)
    })
}

/// Strategy 2: UDS 0x14 on every known ECU
fn clear_with_uds() -> Result<(), ClearFailure> {
    let mut outcome = Err(ClearFailure::NoAnswer);
    for address in super::UDS_ECU_ADDRESSES {
        match clear_uds_on_ecu(address) {
            Ok(()) => outcome = Ok(()),
            Err(ClearFailure::NoAnswer) => {}
            Err(failure @ ClearFailure::ConditionsNotMet(_)) => return Err(failure),
            Err(failure) => {
                dev_log::log_warn("dtc", &format!("UDS 0x14 at {address}: {failure:?}"));
                if outcome.is_err() {
                    outcome = Err(failure);
                }
            }
        }
    }
    let _ = with_real_connection(|conn| conn.reset_headers());
    outcome
}

/// UDS 0x14 FFFFFF on a specific ECU with extended diagnostic session.
/// Safety: sends UDS 0x10 (DiagnosticSessionControl) and 0x14 (ClearDiagnosticInformation).
/// These are pre-authorized by the SafetyGuard check at the `clear_dtcs` entry point.
fn clear_uds_on_ecu(ecu_addr: &str) -> Result<(), ClearFailure> {
    on_connection(|conn| {
        conn.set_ecu_header(ecu_addr)?;
        if !conn.tester_present() {
            return Err(ClearFailure::NoAnswer);
        }
        // Many ECUs require the extended session; the others accept the clear anyway.
        let session = conn.send_command_timeout("10 03", 3000);
        dev_log::log_debug("dtc", &format!("{ecu_addr}: extended session: {session:?}"));
        send_clear(conn, 0x14, "14 FF FF FF", 8000)
    })
}

/// Strategy 4: Mode 04 after full adapter recovery — for stubborn adapters/clones
/// that may have gotten confused by previous UDS commands or session switches.
/// Safety: sends UDS 0x10 01 (default session) before Mode 04. Pre-authorized by `clear_dtcs`.
fn clear_mode04_with_recovery() -> Result<(), ClearFailure> {
    on_connection(|conn| {
        conn.reset_headers()?;
        let _ = conn.send_command_timeout("10 01", 2000); // Default session
        std::thread::sleep(Duration::from_millis(200));

        // Re-set protocol to ensure we're on the right bus
        if !conn.protocol_num.is_empty() {
            let _ = conn.send_command(&format!("ATSP{}", conn.protocol_num));
            std::thread::sleep(Duration::from_millis(300));
        }
        conn.tester_present();
        std::thread::sleep(Duration::from_millis(200));
        send_clear(conn, 0x04, "04", 10_000)
    })
}

/// Strategy 3: Mode 04 with extended diagnostic session opened first.
/// Safety: sends UDS 0x10 03 before Mode 04. Pre-authorized by the SafetyGuard check at `clear_dtcs`.
fn clear_mode04_extended_session() -> Result<(), ClearFailure> {
    on_connection(|conn| {
        conn.reset_headers()?;
        conn.tester_present();
        std::thread::sleep(Duration::from_millis(100));
        let _ = conn.send_command_timeout("10 03", 3000);
        std::thread::sleep(Duration::from_millis(200));
        send_clear(conn, 0x04, "04", 8000)
    })
}

/// `with_real_connection` for steps that report a `ClearFailure`
fn on_connection(
    step: impl FnOnce(&mut Elm327Connection) -> Result<(), ClearFailure>,
) -> Result<(), ClearFailure> {
    with_real_connection(|conn| Ok(step(conn)))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::DtcCode;

    #[test]
    fn confirmation_is_read_from_the_service_byte_only() {
        assert_eq!(parse_clear_response("44", 0x04), Ok(()));
        assert_eq!(parse_clear_response("7E8 01 44", 0x04), Ok(()));
        assert_eq!(
            parse_clear_response("7E8 03 7F 04 11\n7E9 01 44", 0x04),
            Ok(())
        );
        assert_eq!(parse_clear_response("7E80154", 0x14), Ok(()));
        assert!(parse_clear_response("7E8 03 41 44 54", 0x04).is_err());
    }

    #[test]
    fn a_refusal_for_conditions_wins_and_stops_the_attempts() {
        assert!(matches!(
            parse_clear_response("7E8 03 7F 04 11\n7E9 03 7F 04 22", 0x04),
            Err(ClearFailure::ConditionsNotMet(_))
        ));
    }

    #[test]
    fn pending_and_silent_ecus_are_told_apart() {
        assert_eq!(
            parse_clear_response("7E8 03 7F 04 78", 0x04),
            Err(ClearFailure::Pending)
        );
        for silent in ["", "NO DATA"] {
            assert_eq!(
                parse_clear_response(silent, 0x04),
                Err(ClearFailure::NoAnswer)
            );
        }
        assert!(matches!(
            parse_clear_response("7é04", 0x04),
            Err(ClearFailure::Refused(_))
        ));
    }

    #[test]
    fn success_is_only_announced_after_a_complete_read_without_codes() {
        let read = |dtcs: Vec<DtcCode>, complete| Ok(DtcModeRead { dtcs, complete });
        let code = crate::obd::DemoConnection::get_dtcs("en").remove(0);
        assert_eq!(verification_result(&read(vec![], true)), "OK");
        assert_eq!(verification_result(&read(vec![], false)), "UNVERIFIED");
        assert_eq!(verification_result(&read(vec![code], true)), "PARTIAL");
        assert_eq!(
            verification_result(&Err("no answer".to_string())),
            "UNVERIFIED"
        );
    }
}
