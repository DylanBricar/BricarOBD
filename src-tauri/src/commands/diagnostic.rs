use crate::commands::connection::{
    err_msg, is_demo, is_obd_cancelled, with_real_connection, OBDBusyGuard,
};
use crate::models::{FreezeFrameData, PidValue};
use crate::obd::{demo::DemoConnection, dev_log, dtc, frames, pid};
use std::time::{Duration, Instant};
use tauri::command;

fn parse_freeze_frame_payload(response: &str, pid: u8, frame: u8) -> Option<Vec<u8>> {
    let marker = [0x42, pid, frame];
    frames::assemble(response, &marker)
        .into_iter()
        .find(|message| message.complete && message.payload.len() > marker.len())
        .map(|message| message.payload[marker.len()..].to_vec())
}

/// Code that stored the frame; `None` when the frame is empty
fn parse_freeze_frame_dtc(response: &str, frame: u8) -> Option<String> {
    match parse_freeze_frame_payload(response, 0x02, frame)?.as_slice() {
        [0, 0, ..] | [_] | [] => None,
        [high, low, ..] => Some(dtc::decode_dtc_bytes(*high, *low)),
    }
}

const FREEZE_FRAME_PIDS: &[u16] = &[
    0x04, 0x05, 0x06, 0x07, 0x0B, 0x0C, 0x0D, 0x0E, 0x0F, 0x10, 0x11, 0x2F, 0x33, 0x42, 0x44, 0x46,
    0x5C, 0x5E,
];
const FREEZE_FRAME_COUNT: u8 = 4;
/// Keeps the page usable when the vehicle answers slowly
const MAX_SCAN_DURATION: Duration = Duration::from_secs(30);

fn read_freeze_frame_pids(frame: u8, lang: &str, scan_start: Instant) -> Vec<PidValue> {
    let timestamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;
    let mut values = Vec::new();
    for definition in pid::get_pid_definitions(lang) {
        if is_obd_cancelled() || scan_start.elapsed() > MAX_SCAN_DURATION {
            break;
        }
        if !FREEZE_FRAME_PIDS.contains(&definition.pid) {
            continue;
        }
        let pid = definition.pid as u8;
        let command = format!("02{pid:02X}{frame:02X}");
        let value = with_real_connection(|conn| conn.send_command_timeout(&command, 2000))
            .ok()
            .and_then(|response| parse_freeze_frame_payload(&response, pid, frame))
            .and_then(|data| pid::decode_pid(definition.pid, &data));
        if let Some(value) = value {
            values.push(PidValue {
                pid: definition.pid,
                name: definition.name,
                value,
                unit: definition.unit,
                min: definition.min,
                max: definition.max,
                history: vec![],
                timestamp,
            });
        }
    }
    values
}

fn read_freeze_frames(lang: &str) -> Result<Vec<FreezeFrameData>, String> {
    let scan_start = Instant::now();
    let mut stored = Vec::new();
    let mut answered = false;
    let mut last_error = String::new();

    for frame_number in 0..FREEZE_FRAME_COUNT {
        if is_obd_cancelled() || scan_start.elapsed() > MAX_SCAN_DURATION {
            dev_log::log_warn("diagnostic", "Freeze frame scan stopped before the end");
            break;
        }
        let command = format!("0202{frame_number:02X}");
        let response = match with_real_connection(|conn| conn.send_command_timeout(&command, 3000))
        {
            Ok(response) => response,
            Err(error) => {
                dev_log::log_debug(
                    "diagnostic",
                    &format!("Frame {frame_number} query failed: {error}"),
                );
                last_error = error;
                continue;
            }
        };
        answered |= !response.is_empty();
        let Some(dtc_code) = parse_freeze_frame_dtc(&response, frame_number) else {
            continue;
        };
        let pids = read_freeze_frame_pids(frame_number, lang, scan_start);
        dev_log::log_info(
            "diagnostic",
            &format!("Frame {frame_number}: {} PIDs for {dtc_code}", pids.len()),
        );
        stored.push(FreezeFrameData {
            dtc_code,
            frame_number,
            pids,
        });
    }

    if answered || !stored.is_empty() {
        Ok(stored)
    } else {
        dev_log::log_warn("diagnostic", &format!("No freeze frame read: {last_error}"));
        Err(no_answer_error())
    }
}

/// Shown instead of an empty result when the vehicle did not answer
pub(super) fn no_answer_error() -> String {
    err_msg(
        "Le véhicule n'a pas répondu. Vérifiez que le contact est mis et l'adaptateur bien branché, puis réessayez.",
        "The vehicle did not answer. Check that the ignition is on and the adapter is plugged in, then try again.",
    )
}

/// Get Mode 02 Freeze Frame data — reads frames 0 through 3
#[command]
pub async fn get_freeze_frame(lang: Option<String>) -> Result<Vec<FreezeFrameData>, String> {
    tokio::task::spawn_blocking(move || {
        let lang = lang.as_deref().unwrap_or("en");
        if is_demo() {
            dev_log::log_info("diagnostic", "Demo mode: returning simulated freeze frame");
            return Ok(DemoConnection::get_freeze_frame(lang).into_iter().collect());
        }
        let _guard = OBDBusyGuard::acquire_with_wait(10)?;
        read_freeze_frames(lang)
    })
    .await
    .map_err(|e| format!("Task error: {}", e))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn freeze_frame_payload_skips_frame_number_and_can_header() {
        assert_eq!(
            parse_freeze_frame_payload("7E8 05 42 0C 00 1A F8", 0x0C, 0),
            Some(vec![0x1A, 0xF8]),
        );
    }

    #[test]
    fn freeze_frame_payload_requires_requested_frame() {
        assert_eq!(parse_freeze_frame_payload("42 0C 01 1A F8", 0x0C, 0), None,);
    }

    #[test]
    fn an_empty_or_cut_frame_has_no_code() {
        assert_eq!(parse_freeze_frame_dtc("42 02 00 00 00", 0), None);
        assert_eq!(parse_freeze_frame_dtc("42 02 00 01", 0), None);
        assert_eq!(
            parse_freeze_frame_dtc("7E8054202000420", 0).as_deref(),
            Some("P0420")
        );
    }
}
