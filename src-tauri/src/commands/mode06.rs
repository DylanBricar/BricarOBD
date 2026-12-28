use crate::commands::connection::{
    err_msg, is_demo, is_obd_cancelled, with_real_connection, OBDBusyGuard,
};
use crate::commands::diagnostic::no_answer_error;
use crate::commands::mode06_names::{legacy_test_name, monitor_test_name};
use crate::commands::mode06_units::scaling;
use crate::models::Mode06Result;
use crate::obd::{demo::DemoConnection, dev_log, frames};
use std::time::Duration;
use tauri::command;

/// CAN record: monitor, test, unit, then value, minimum and maximum (2 bytes each)
const CAN_RECORD_LENGTH: usize = 9;
/// Older protocols: service, test, limit type and component, value, limit
const LEGACY_MESSAGE_LENGTH: usize = 7;
/// Older protocols: set when the limit is a minimum, clear when it is a maximum
const LEGACY_LIMIT_IS_MINIMUM: u8 = 0x80;
/// Every 0x20 identifiers, one of them asks for the list of the next ones
const RANGE_SIZE: u8 = 0x20;
/// Clone adapters lose characters when requests follow each other too fast
const REQUEST_DELAY: Duration = Duration::from_millis(50);

/// Identifiers that every ECU declares for the range starting at `base`
fn parse_supported_ids(response: &str, base: u8) -> Vec<u8> {
    let mut ids = Vec::new();
    for message in frames::assemble(response, &[0x46, base]) {
        let data = &message.payload[2..];
        // Older protocols put a filler byte before the four bitmap bytes.
        let bitmap = if data.len() > 4 && data[0] == 0xFF {
            &data[1..]
        } else {
            data
        };
        for (index, byte) in bitmap.iter().take(4).enumerate() {
            for bit in 0..8 {
                if byte & (0x80 >> bit) != 0 {
                    ids.extend(base.checked_add((index * 8 + bit + 1) as u8));
                }
            }
        }
    }
    ids.sort_unstable();
    ids.dedup();
    ids
}

fn word(bytes: &[u8]) -> u16 {
    (u16::from(bytes[0]) << 8) | u16::from(bytes[1])
}

fn parse_can_record(record: &[u8; CAN_RECORD_LENGTH], lang: &str) -> Option<Mode06Result> {
    let [mid, tid, unit_id, ..] = *record;
    let raw = [
        word(&record[3..5]),
        word(&record[5..7]),
        word(&record[7..9]),
    ];
    if raw == [0, 0, 0] {
        // Standard value of a test that has not run since the codes were cleared.
        return None;
    }
    let scaling = scaling(unit_id);
    let [test_value, min_limit, max_limit] = raw.map(|value| scaling.apply(value));
    Some(Mode06Result {
        tid,
        mid,
        name: monitor_test_name(mid, tid, lang),
        unit: scaling.unit.to_string(),
        test_value,
        min_limit: Some(min_limit),
        max_limit: Some(max_limit),
        passed: test_value >= min_limit && test_value <= max_limit,
    })
}

fn parse_legacy_message(payload: &[u8], lang: &str) -> Mode06Result {
    let (tid, component) = (payload[1], payload[2]);
    let test_value = f64::from(word(&payload[3..5]));
    let limit = f64::from(word(&payload[5..7]));
    let is_minimum = component & LEGACY_LIMIT_IS_MINIMUM != 0;
    let mid = component & !LEGACY_LIMIT_IS_MINIMUM;
    Mode06Result {
        tid,
        mid,
        name: legacy_test_name(tid, mid, lang),
        unit: String::new(),
        test_value,
        min_limit: is_minimum.then_some(limit),
        max_limit: (!is_minimum).then_some(limit),
        passed: if is_minimum {
            test_value >= limit
        } else {
            test_value <= limit
        },
    }
}

/// Test results of an answer. The message length tells the two layouts apart.
fn parse_mode06_results(response: &str, lang: &str) -> Vec<Mode06Result> {
    let mut results = Vec::new();
    for message in frames::assemble(response, &[0x46]) {
        let payload = &message.payload;
        if !message.complete || payload.get(1).is_none_or(|id| id % RANGE_SIZE == 0) {
            continue;
        }
        let (records, rest) = payload[1..].as_chunks::<CAN_RECORD_LENGTH>();
        if rest.is_empty() {
            results.extend(
                records
                    .iter()
                    .filter_map(|record| parse_can_record(record, lang)),
            );
        } else if payload.len() == LEGACY_MESSAGE_LENGTH {
            results.push(parse_legacy_message(payload, lang));
        }
    }
    results
}

fn read_supported_ids() -> Result<Vec<u8>, String> {
    let mut supported = Vec::new();
    let mut base = 0u8;
    loop {
        let command = format!("06{base:02X}");
        let response = with_real_connection(|conn| conn.send_command_timeout(&command, 5000));
        if base == 0 {
            let response = response?;
            if response.is_empty() {
                return Err(no_answer_error());
            }
            supported = parse_supported_ids(&response, base);
        } else if let Ok(response) = response {
            supported.extend(parse_supported_ids(&response, base));
        }
        match base.checked_add(RANGE_SIZE) {
            Some(next) if supported.contains(&next) => base = next,
            _ => break,
        }
    }
    supported.retain(|id| id % RANGE_SIZE != 0);
    Ok(supported)
}

fn read_mode06_results(lang: &str) -> Result<Vec<Mode06Result>, String> {
    let ids = read_supported_ids()?;
    let mut results = Vec::new();
    let mut failures = 0;
    for id in &ids {
        if is_obd_cancelled() {
            break;
        }
        let command = format!("06{id:02X}");
        match with_real_connection(|conn| conn.send_command_timeout(&command, 5000)) {
            Ok(response) => results.extend(parse_mode06_results(&response, lang)),
            Err(error) => {
                failures += 1;
                dev_log::log_debug("diagnostic", &format!("Mode 06 {id:02X} failed: {error}"));
            }
        }
        std::thread::sleep(REQUEST_DELAY);
    }
    dev_log::log_info(
        "diagnostic",
        &format!(
            "Mode 06: {} results from {} monitors, {failures} failures",
            results.len(),
            ids.len()
        ),
    );
    if results.is_empty() && failures > 0 {
        return Err(err_msg(
            "Les résultats des tests n'ont pas pu être lus. Réessayez.",
            "The test results could not be read. Try again.",
        ));
    }
    Ok(results)
}

/// Get Mode 06 On-Board Monitoring Test Results
#[command]
pub async fn get_mode06_results(lang: Option<String>) -> Result<Vec<Mode06Result>, String> {
    tokio::task::spawn_blocking(move || {
        let lang = lang.as_deref().unwrap_or("en");
        if is_demo() {
            dev_log::log_info(
                "diagnostic",
                "Demo mode: returning simulated Mode 06 results",
            );
            return Ok(DemoConnection::get_mode06_results(lang));
        }
        let _guard = OBDBusyGuard::acquire_with_wait(10)?;
        read_mode06_results(lang)
    })
    .await
    .map_err(|e| format!("Task error: {}", e))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn supported_ids_are_read_for_each_range_and_ecu() {
        assert_eq!(parse_supported_ids("46 00 81 00 00 01", 0), [1, 8, 0x20]);
        assert_eq!(parse_supported_ids("46 20 80 00 00 00", 0x20), [0x21]);
        assert_eq!(parse_supported_ids("46 00 FF 80 00 00 00", 0), [1]);
        assert_eq!(
            parse_supported_ids("7E8 06 46 00 80 00 00 00\n7E9 06 46 00 40 00 00 00", 0),
            [1, 2]
        );
        assert!(parse_supported_ids("", 0).is_empty());
        assert!(parse_supported_ids("45 00 80 00 00 00", 0).is_empty());
        assert_eq!(parse_supported_ids("46 E0 00 00 00 03", 0xE0), [0xFF]);
    }

    #[test]
    fn can_record_reads_monitor_test_unit_value_and_limits_in_order() {
        // Monitor 01, test 05, unit 10 (1 ms): 80 ms, limits 0 to 100 ms
        let results = parse_mode06_results("46 01 05 10 00 50 00 00 00 64", "en");
        assert_eq!(results.len(), 1);
        let result = &results[0];
        assert_eq!((result.mid, result.tid), (0x01, 0x05));
        assert_eq!(result.unit, "ms");
        assert_eq!(result.test_value, 80.0);
        assert_eq!(
            (result.min_limit, result.max_limit),
            (Some(0.0), Some(100.0))
        );
        assert!(result.passed);
    }

    #[test]
    fn results_split_over_frames_are_all_read() {
        let response = "7E8 10 13 46 A2 0B 24 00 00\n\
                        7E8 21 00 00 FF FF A2 0C 24\n\
                        7E8 22 00 07 00 00 00 05 AA";
        let results = parse_mode06_results(response, "en");
        assert_eq!(results.len(), 2);
        assert!(results[0].passed);
        assert_eq!(results[1].test_value, 7.0);
        assert!(!results[1].passed);
    }

    #[test]
    fn signed_units_compare_negative_values() {
        // Unit 8A: -1 raw, limits -2 to 1 raw
        let results = parse_mode06_results("46 3B 80 8A FF FF FF FE 00 01", "en");
        assert!(results[0].passed);
        assert!(results[0].test_value < 0.0);
    }

    #[test]
    fn limits_are_included_and_values_outside_fail() {
        for (value, passed) in [("40", true), ("60", true), ("39", false), ("61", false)] {
            let response = format!("46 01 05 10 00 {value} 00 40 00 60");
            assert_eq!(
                parse_mode06_results(&response, "en")[0].passed,
                passed,
                "{value}"
            );
        }
    }

    #[test]
    fn a_test_that_has_not_run_is_not_a_success() {
        assert!(parse_mode06_results("46 21 80 01 00 00 00 00 00 00", "en").is_empty());
    }

    #[test]
    fn older_protocols_send_a_single_limit() {
        let maximum = &parse_mode06_results("46 02 01 00 50 00 40", "en")[0];
        assert_eq!((maximum.min_limit, maximum.max_limit), (None, Some(64.0)));
        assert!(!maximum.passed);
        let minimum = &parse_mode06_results("46 02 81 00 50 00 40", "en")[0];
        assert_eq!((minimum.min_limit, minimum.max_limit), (Some(64.0), None));
        assert!(minimum.passed);
    }

    #[test]
    fn cut_or_foreign_answers_give_no_result() {
        for response in [
            "",
            "46 01 00",
            "45 01 05 10 00 50 00 00 00 64",
            "46 00 80 00 00 00",
            "7E8 10 0A 46 01 05 10 00 50",
            "46 01 05 10 00 50 00 00 00",
        ] {
            assert!(
                parse_mode06_results(response, "en").is_empty(),
                "{response}"
            );
        }
    }
}
