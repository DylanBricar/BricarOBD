use crate::commands::connection::{is_demo, with_real_connection};
use crate::commands::{ecu_scan, OBDBusyGuard};
use crate::models::{DtcCode, DtcStatus};
use crate::obd::demo::DemoConnection;
use crate::obd::dev_log;
use crate::obd::{dtc, frames};
use tauri::command;

/// Codes of one Mode 03/07/0A read. `complete` is false when a frame was lost.
pub(super) struct DtcModeRead {
    pub dtcs: Vec<DtcCode>,
    pub complete: bool,
}

/// Read all DTCs — Mode 03 (active), Mode 07 (pending), Mode 0A (permanent) + UDS 0x19
///
/// An empty list means that the vehicle answered and reported no code. When
/// nothing could be read, this is an error: "no fault" must never be a guess.
#[command]
pub async fn read_all_dtcs(lang: Option<String>) -> Result<Vec<DtcCode>, String> {
    tokio::task::spawn_blocking(move || {
        let lang = lang.as_deref().unwrap_or("en");
        if is_demo() {
            dev_log::log_info("dtc", "Demo mode: returning simulated DTCs");
            return Ok(DemoConnection::get_dtcs(lang));
        }

        let _guard = OBDBusyGuard::acquire_with_wait(10)?;

        dev_log::log_info("dtc", "Real mode: starting DTC scan");

        let mut all_dtcs: Vec<DtcCode> = Vec::new();
        let mut confirmed_codes_read = false;

        // ====== OBD-II Standard Modes ======
        // Mode 0A does not exist on every vehicle, Mode 07 on older ones.
        for (mode, status) in [
            ("03", DtcStatus::Active),
            ("07", DtcStatus::Pending),
            ("0A", DtcStatus::Permanent),
        ] {
            match read_dtc_mode_with_retry(mode, status.clone(), &format!("OBD Mode {mode}"), lang)
            {
                Ok(read) => {
                    dev_log::log_info(
                        "dtc",
                        &format!("Mode {mode} ({status:?}): {} DTCs", read.dtcs.len()),
                    );
                    if status == DtcStatus::Active {
                        confirmed_codes_read = read.complete;
                    }
                    all_dtcs.extend(read.dtcs);
                }
                Err(e) => dev_log::log_warn("dtc", &format!("Mode {mode} failed: {e}")),
            }
        }

        // ====== UDS 0x19 — Read DTC by Status Mask ======
        for addr in super::UDS_ECU_ADDRESSES {
            dev_log::log_debug("dtc", &format!("Probing UDS DTC at {}", addr));

            if with_real_connection(|conn| conn.set_ecu_header(addr)).is_err() {
                continue;
            }

            let timeout_ms = match *addr {
                "7E0" | "7E1" | "7E2" | "7E3" | "7E4" | "7E5" | "7E6" | "7E7" | "7DF" => 5000,
                _ => 2000,
            };

            // UDS 0x19 02 FF — Read all DTCs by status mask
            if let Ok(response) =
                with_real_connection(|conn| conn.send_command_timeout("1902FF", timeout_ms))
            {
                if is_uds_dtc_list_complete(&response, 0x02) {
                    confirmed_codes_read = true;
                }
                let uds_dtcs =
                    dtc::parse_uds_dtc_response(&response, 0x02, &format!("UDS 0x19 ({addr})"), lang);
                if !uds_dtcs.is_empty() {
                    dev_log::log_info(
                        "dtc",
                        &format!("UDS 0x19 at {}: {} DTCs", addr, uds_dtcs.len()),
                    );
                    all_dtcs.extend(uds_dtcs);
                }
            }

            // 0x19 0F FF — mirror memory DTCs
            if let Ok(response) =
                with_real_connection(|conn| conn.send_command_timeout("190FFF", timeout_ms))
            {
                let source = format!("UDS 0x19 0F ({addr})");
                let mirror_dtcs = dtc::parse_uds_dtc_response(&response, 0x0F, &source, lang);
                all_dtcs.extend(mirror_dtcs.into_iter().map(|dtc| DtcCode {
                    status: DtcStatus::Pending,
                    ..dtc
                }));
            }
        }

        let _ = with_real_connection(|conn| conn.reset_headers());

        if all_dtcs.is_empty() && !confirmed_codes_read {
            dev_log::log_error("dtc", "No DTC mode could be read");
            return Err(crate::commands::connection::err_msg(
                "Lecture des codes impossible : le véhicule n'a pas répondu. Vérifiez que le contact est mis et l'adaptateur bien branché, puis réessayez.",
                "Could not read the codes: the vehicle did not answer. Check that the ignition is on and the adapter is plugged in, then try again.",
            ));
        }

        // ====== Deduplicate ======
        // First pass: remove exact duplicates (same code + status)
        let mut seen = std::collections::HashSet::new();
        all_dtcs.retain(|d| seen.insert((d.code.clone(), format!("{:?}", d.status))));

        // Second pass: if same code appears as both Active and Pending, keep only Active
        // A DTC cannot logically be "pending confirmation" if it's already confirmed/active
        let active_codes: std::collections::HashSet<String> = all_dtcs
            .iter()
            .filter(|d| d.status == DtcStatus::Active)
            .map(|d| d.code.clone())
            .collect();
        all_dtcs.retain(|d| !(d.status == DtcStatus::Pending && active_codes.contains(&d.code)));

        // ====== Persist DTCs to database ======
        if !all_dtcs.is_empty() {
            let vin = with_real_connection(|conn| Ok(conn.vin.clone()))
                .unwrap_or_else(|_| "unknown".to_string());
            if let Err(e) = super::database::with_db(|db| {
                db.execute_batch("BEGIN")?;
                for dtc in &all_dtcs {
                    if let Err(e) = db.save_dtc(
                        &dtc.code,
                        &dtc.description,
                        &format!("{:?}", dtc.status),
                        &dtc.source,
                        &vin,
                    ) {
                        let _ = db.execute_batch("ROLLBACK");
                        return Err(e);
                    }
                }
                db.execute_batch("COMMIT")?;
                Ok(())
            }) {
                dev_log::log_warn("dtc", &format!("Failed to persist DTCs to database: {}", e));
            }
        }

        // ====== Enrich DTCs with ECU context ======
        for dtc in &mut all_dtcs {
            dtc.ecu_context = dtc
                .ecu_context
                .as_deref()
                .and_then(request_address)
                .or_else(|| uds_source_address(&dtc.source))
                .and_then(|address| ecu_scan::ecu_name_at(&address, lang));
        }

        dev_log::log_info(
            "dtc",
            &format!("DTC scan complete: {} unique DTCs found", all_dtcs.len()),
        );
        tracing::info!("Read {} DTCs from vehicle", all_dtcs.len());
        Ok(all_dtcs)
    })
    .await
    .map_err(|e| format!("Task error: {}", e))?
}

/// `7E8` (answer) → `7E0` (request), the pairing ISO 15765-4 sets for 11-bit identifiers
fn request_address(response_header: &str) -> Option<String> {
    let identifier = u16::from_str_radix(response_header, 16).ok()?;
    (0x7E8..=0x7EF)
        .contains(&identifier)
        .then(|| format!("{:03X}", identifier - 8))
}

/// `UDS 0x19 (7E0)` → `7E0`
fn uds_source_address(source: &str) -> Option<String> {
    let (_, address) = source.split_once('(')?;
    Some(address.trim_end_matches(')').to_string())
}

fn is_uds_dtc_list_complete(response: &str, sub_function: u8) -> bool {
    let messages = frames::assemble(response, &[0x59, sub_function]);
    !messages.is_empty()
        && !frames::is_truncated(response)
        && messages.iter().all(|message| message.complete)
}

/// Read DTCs from a specific OBD mode with retry logic
pub(super) fn read_dtc_mode_with_retry(
    mode: &str,
    status: DtcStatus,
    source: &str,
    lang: &str,
) -> Result<DtcModeRead, String> {
    let mut last_result = Err(format!("Mode {mode} was not sent"));
    for attempt in 0..2 {
        if attempt > 0 {
            let _ = with_real_connection(|conn| {
                conn.tester_present();
                Ok(())
            });
            std::thread::sleep(std::time::Duration::from_millis(200));
        }
        last_result = with_real_connection(|conn| {
            let response = conn.send_command_timeout(mode, 5000)?;
            let on_can = matches!(conn.protocol_num.as_str(), "6" | "7" | "8" | "9");
            interpret_dtc_mode(&response, on_can, status.clone(), source, lang)
        });
        match &last_result {
            Ok(read) if read.complete => break,
            Ok(_) => dev_log::log_warn("dtc", &format!("Mode {mode}: incomplete answer")),
            Err(e) => dev_log::log_debug("dtc", &format!("Mode {mode}: {e}")),
        }
    }
    last_result
}

/// Tell "no code" apart from "no answer"
fn interpret_dtc_mode(
    response: &str,
    on_can: bool,
    status: DtcStatus,
    source: &str,
    lang: &str,
) -> Result<DtcModeRead, String> {
    let messages = frames::assemble(response, &[dtc::dtc_response_service(&status)]);
    if messages.is_empty() {
        // A CAN engine controller always answers Mode 03, even without a code.
        // Older protocols are allowed to stay silent when there is none.
        let silence_means_no_code = response.contains("NO DATA") && !on_can;
        return if silence_means_no_code {
            Ok(DtcModeRead {
                dtcs: Vec::new(),
                complete: true,
            })
        } else {
            Err(format!("no usable answer: {response:?}"))
        };
    }
    Ok(DtcModeRead {
        dtcs: dtc::parse_dtc_response(response, status, source, lang),
        complete: !frames::is_truncated(response)
            && messages.iter().all(|message| message.complete),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn interpret(response: &str, on_can: bool) -> Result<DtcModeRead, String> {
        interpret_dtc_mode(response, on_can, DtcStatus::Active, "OBD Mode 03", "en")
    }

    #[test]
    fn a_silent_or_unreadable_vehicle_is_not_a_vehicle_without_faults() {
        assert!(interpret("NO DATA", true).is_err());
        assert!(interpret("", true).is_err());
        assert!(interpret("", false).is_err());
        assert!(interpret("7E8 03 7F 03 11", true).is_err());
    }

    #[test]
    fn an_answer_without_code_is_a_complete_read() {
        for (response, on_can) in [
            ("43 00", true),
            ("43 00 00 00 00 00 00", false),
            ("NO DATA", false),
        ] {
            let read = interpret(response, on_can).expect("readable answer");
            assert!(read.dtcs.is_empty() && read.complete, "{response}");
        }
    }

    #[test]
    fn a_lost_frame_keeps_the_codes_but_is_reported_as_incomplete() {
        let read = interpret("7E8 10 0A 43 04 01 23 04 56", true).expect("first frame");
        assert_eq!(read.dtcs.len(), 2);
        assert!(!read.complete);
        assert!(!interpret("43 01 01 23\n<TIMEOUT", true).unwrap().complete);
    }

    #[test]
    fn ecu_addresses_come_from_the_answer_or_the_source() {
        assert_eq!(request_address("7E9").as_deref(), Some("7E1"));
        assert_eq!(request_address("18DAF110"), None);
        assert_eq!(
            uds_source_address("UDS 0x19 0F (75D)").as_deref(),
            Some("75D")
        );
        assert_eq!(uds_source_address("OBD Mode 03"), None);
    }
}
