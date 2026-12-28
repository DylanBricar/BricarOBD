use super::Elm327Connection;
use crate::obd::{dev_log, frames};
use std::time::Duration;
use tracing::debug;

impl Elm327Connection {
    /// Data of the first whole message, after its service and PID bytes.
    fn parse_framed_response(response: &str, marker: &[u8]) -> Option<Vec<u8>> {
        frames::assemble(response, marker)
            .into_iter()
            .find(|message| message.complete && message.payload.len() > marker.len())
            .map(|message| message.payload[marker.len()..].to_vec())
    }

    pub(crate) fn parse_did_response(response: &str, did: u16) -> Option<Vec<u8>> {
        let marker = [0x62, (did >> 8) as u8, did as u8];
        Self::parse_framed_response(response, &marker)
    }

    fn contains_negative_response(response: &str, requested_service: u8) -> bool {
        frames::negative_response_code(response, requested_service).is_some()
    }

    fn parse_pid_response(response: &str, mode: u8, pid: u8) -> Option<Vec<u8>> {
        Self::parse_framed_response(response, &[mode + 0x40, pid])
    }

    // ==================== PID QUERY WITH RESILIENCE ====================

    /// Send OBD-II PID request with retry logic and error recovery
    pub fn query_pid(&mut self, mode: u8, pid: u8) -> Result<Vec<u8>, String> {
        let cmd = format!("{:02X}{:02X}", mode, pid);

        // If we know supported PIDs and this one isn't listed, skip it
        if mode == 0x01 && !self.supported_pids.is_empty() && !self.is_pid_supported(pid) {
            return Err(format!("PID {:02X} not in supported list", pid));
        }

        // Try up to 3 times with escalating recovery
        for attempt in 0..3 {
            let response = match self.send_command(&cmd) {
                Ok(r) => r,
                Err(e) => {
                    if attempt < 2 {
                        debug!(
                            "PID {:02X} attempt {} failed: {}, retrying...",
                            pid,
                            attempt + 1,
                            e
                        );
                        // Escalating recovery
                        if attempt == 0 {
                            std::thread::sleep(Duration::from_millis(100));
                        } else {
                            // On second retry, try recovery sequence
                            dev_log::log_warn(
                                "obd",
                                &format!("PID {:02X} retry with recovery", pid),
                            );
                            let _ = self.send_command("3E00"); // TesterPresent wake-up
                            std::thread::sleep(Duration::from_millis(200));
                        }
                        continue;
                    }
                    return Err(e);
                }
            };

            // Another ECU may refuse or stay silent while one answers.
            if let Some(bytes) = Self::parse_pid_response(&response, mode, pid) {
                return Ok(bytes);
            }

            // Check for "NO DATA" — PID not supported by this ECU
            if response.contains("NO DATA") {
                return Err(format!("PID {:02X} not supported (NO DATA)", pid));
            }

            // Check for negative response (7F = error)
            if Self::contains_negative_response(&response, mode) {
                // 7F XX 31 = serviceNotSupported, 7F XX 12 = subFunctionNotSupported
                return Err(format!("PID {:02X} negative response: {}", pid, response));
            }

            if attempt < 2 {
                debug!("PID {:02X} parse failed, retrying...", pid);
                std::thread::sleep(Duration::from_millis(50 * (attempt as u64 + 1)));
            }
        }

        Err(format!(
            "Invalid response for PID {:02X} after 3 attempts",
            pid
        ))
    }

    /// Query a UDS DID (Service 0x22) with multi-frame support
    pub fn query_did(&mut self, did: u16) -> Result<Vec<u8>, String> {
        let cmd = format!("22{:04X}", did);
        let response = self.send_command_timeout(&cmd, 3000)?;

        if let Some(bytes) = Self::parse_did_response(&response, did) {
            return Ok(bytes);
        }

        if response.contains("NO DATA") {
            return Err(format!("DID {:04X} not supported", did));
        }

        if Self::contains_negative_response(&response, 0x22) {
            return Err(format!("DID {:04X} negative response", did));
        }

        Err(format!("Invalid response for DID {:04X}", did))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::obd::transport::{OBDTransport, TransportType};
    use serde::Deserialize;
    use std::collections::VecDeque;

    #[derive(Deserialize)]
    struct ReplayExchange {
        command: String,
        response: String,
    }

    struct ReplayTransport {
        exchanges: VecDeque<ReplayExchange>,
        pending: VecDeque<u8>,
    }

    impl ReplayTransport {
        fn from_json(json: &str) -> Self {
            Self {
                exchanges: serde_json::from_str(json).expect("valid ELM327 replay corpus"),
                pending: VecDeque::new(),
            }
        }
    }

    impl OBDTransport for ReplayTransport {
        fn write_bytes(&mut self, data: &[u8]) -> Result<(), String> {
            let actual = std::str::from_utf8(data)
                .map_err(|error| error.to_string())?
                .trim_end_matches('\r');
            let exchange = self
                .exchanges
                .pop_front()
                .ok_or_else(|| format!("Unexpected command: {actual}"))?;
            if exchange.command != actual {
                return Err(format!(
                    "Replay command mismatch: expected {}, got {actual}",
                    exchange.command
                ));
            }
            self.pending.extend(exchange.response.bytes());
            self.pending.push_back(b'>');
            Ok(())
        }

        fn read_bytes(&mut self, buffer: &mut [u8], _timeout_ms: u64) -> Result<usize, String> {
            let count = buffer.len().min(self.pending.len()).min(17);
            for slot in &mut buffer[..count] {
                *slot = self.pending.pop_front().expect("pending byte");
            }
            Ok(count)
        }

        fn flush(&mut self) -> Result<(), String> {
            Ok(())
        }

        fn transport_type(&self) -> TransportType {
            TransportType::Serial
        }

        fn close(&mut self) {}
    }

    #[test]
    fn parses_pid_data_after_positive_response_not_after_can_header() {
        assert_eq!(
            Elm327Connection::parse_pid_response("7E8 04 41 0C 1A F8", 0x01, 0x0C),
            Some(vec![0x1A, 0xF8]),
        );
    }

    #[test]
    fn does_not_mix_second_ecu_response_into_pid_data() {
        assert_eq!(
            Elm327Connection::parse_pid_response(
                "7E8 04 41 0C 1A F8\n7E9 04 41 0C 00 00",
                0x01,
                0x0C,
            ),
            Some(vec![0x1A, 0xF8]),
        );
    }

    #[test]
    fn assembles_multiframe_mode09_response() {
        let response = concat!(
            "7E8 10 0C 49 04 01 56 46\n",
            "7E9 05 49 04 01 42 41\n",
            "7E8 21 33 4C 43 42 48 5A 36"
        );
        assert_eq!(
            Elm327Connection::parse_pid_response(response, 0x09, 0x04),
            Some(b"\x01VF3LCBHZ6".to_vec())
        );
    }

    #[test]
    fn reassembles_headered_isotp_did_response() {
        let response = concat!(
            "7E8 10 0C 62 F1 90 56 46\n",
            "7E9 21 FF FF FF FF FF FF FF\n",
            "7E8 21 33 4C 43 42 48 5A 36\n",
            "7E8 22 4A 53 30 30 30 30 30"
        );
        assert_eq!(
            Elm327Connection::parse_did_response(response, 0xF190),
            Some(b"VF3LCBHZ6".to_vec())
        );
    }

    #[test]
    fn a_truncated_message_is_not_returned_as_a_value() {
        assert_eq!(
            Elm327Connection::parse_did_response("7E8 10 0C 62 F1 90 56 46 33", 0xF190),
            None
        );
    }

    #[test]
    fn payload_byte_7f_is_not_a_negative_response() {
        assert!(!Elm327Connection::contains_negative_response(
            "7E8 05 62 20 60 7F 01",
            0x22
        ));
        assert!(Elm327Connection::contains_negative_response(
            "7E8 03 7F 22 31",
            0x22
        ));
    }

    #[test]
    fn replays_live_rpm_and_injector_correction_over_transport() {
        let corpus = include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/tests/fixtures/elm327/engine-live-data.json"
        ));
        let mut connection = Elm327Connection::new();
        connection.transport = Some(Box::new(ReplayTransport::from_json(corpus)));

        assert_eq!(connection.query_pid(0x01, 0x0C), Ok(vec![0x1A, 0xF8]));
        assert_eq!(
            connection.query_did(0x2060),
            Ok(vec![0x00, 0x64, 0xFF, 0x9C])
        );
    }
}
