//! Full code reads against a simulated adapter and vehicle: no real hardware.

use bricarobd_lib::commands::connection::{ConnectionMode, CONNECTION};
use bricarobd_lib::commands::dtc::read_all_dtcs;
use bricarobd_lib::models::DtcCode;
use bricarobd_lib::obd::transport::{OBDTransport, TransportType};
use bricarobd_lib::obd::Elm327Connection;
use std::collections::VecDeque;
use std::sync::{Arc, Mutex, MutexGuard};

/// The application has a single connection: one vehicle at a time.
static ONE_VEHICLE: Mutex<()> = Mutex::new(());

const NO_DATA: &str = "NO DATA";

#[derive(Default)]
struct Vehicle {
    protocol: char,
    is_ignition_off: bool,
    /// Clones that do not know these commands answer `?`
    refused: &'static [&'static str],
    has_headers: bool,
    /// Protocol imposed by the interface, `None` while the adapter searches by itself
    imposed_protocol: Option<char>,
    header: Option<String>,
    mode_03: &'static str,
    /// Answer of the ECU that the interface addresses at 0x75D
    uds_at_75d: &'static str,
    received: Vec<String>,
}

impl Vehicle {
    fn answer(&mut self, command: &str) -> String {
        self.received.push(command.to_string());
        if self
            .refused
            .iter()
            .any(|refused| command.starts_with(refused))
        {
            return "?".to_string();
        }
        if let Some(protocol) = command.strip_prefix("ATSP") {
            self.imposed_protocol = protocol.chars().next().filter(|digit| *digit != '0');
        }
        match command {
            "ATZ" | "ATI" => "ELM327 v1.5a".to_string(),
            "ATDPN" => format!("A{}", self.protocol),
            "ATRV" => "12.6V".to_string(),
            "ATH0" | "ATH1" => {
                self.has_headers = command == "ATH1";
                "OK".to_string()
            }
            _ => match command.strip_prefix("ATSH") {
                Some(header) => {
                    self.header = Some(header.to_string());
                    "OK".to_string()
                }
                None if command.starts_with("AT") => "OK".to_string(),
                None => self.bus_answer(command).to_string(),
            },
        }
    }

    fn bus_answer(&self, command: &str) -> &'static str {
        let is_broadcast = match self.header.as_deref() {
            None => true,
            Some("7DF") => matches!(self.protocol, '6' | '8'),
            Some("DB33F1") => matches!(self.protocol, '7' | '9'),
            Some(_) => false,
        };
        let is_other_protocol = self
            .imposed_protocol
            .is_some_and(|protocol| protocol != self.protocol);
        if self.is_ignition_off || is_other_protocol {
            return NO_DATA;
        }
        match (command, self.header.as_deref()) {
            ("0100", _) if is_broadcast && self.has_headers => match self.protocol {
                '6' | '8' => "7E8 06 41 00 BE 1F B8 10",
                '7' | '9' => "18 DA F1 10 06 41 00 BE 1F B8 10",
                _ => "48 6B 10 41 00 BE 1F B8 10 4A",
            },
            ("0100", _) if is_broadcast => "41 00 BE 1F B8 10",
            ("03", _) if is_broadcast => self.mode_03,
            ("1902FF", Some("75D")) => self.uds_at_75d,
            _ => NO_DATA,
        }
    }
}

struct SimulatedAdapter {
    vehicle: Arc<Mutex<Vehicle>>,
    pending: VecDeque<u8>,
}

impl OBDTransport for SimulatedAdapter {
    fn write_bytes(&mut self, data: &[u8]) -> Result<(), String> {
        let command = String::from_utf8_lossy(data).trim().to_string();
        let answer = self.vehicle.lock().unwrap().answer(&command);
        self.pending.extend(format!("{answer}\r\r>").bytes());
        Ok(())
    }

    fn read_bytes(&mut self, buf: &mut [u8], _timeout_ms: u64) -> Result<usize, String> {
        let count = buf.len().min(self.pending.len());
        for (slot, byte) in buf.iter_mut().zip(self.pending.drain(..count)) {
            *slot = byte;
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

struct Session {
    vehicle: Arc<Mutex<Vehicle>>,
    _one_vehicle: MutexGuard<'static, ()>,
}

impl Session {
    fn open(vehicle: Vehicle) -> Self {
        let one_vehicle = ONE_VEHICLE.lock().unwrap_or_else(|e| e.into_inner());
        let vehicle = Arc::new(Mutex::new(vehicle));
        let mut connection = Elm327Connection::new();
        connection
            .connect_transport(Box::new(SimulatedAdapter {
                vehicle: Arc::clone(&vehicle),
                pending: VecDeque::new(),
            }))
            .expect("the simulated vehicle answers");
        *CONNECTION.lock().unwrap_or_else(|e| e.into_inner()) =
            ConnectionMode::Real(Box::new(connection));
        Self {
            vehicle,
            _one_vehicle: one_vehicle,
        }
    }

    fn read_codes(&self) -> Result<Vec<String>, String> {
        let codes: Vec<DtcCode> =
            tauri::async_runtime::block_on(read_all_dtcs(Some("en".to_string())))?;
        Ok(codes.into_iter().map(|dtc| dtc.code).collect())
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        *CONNECTION.lock().unwrap_or_else(|e| e.into_inner()) = ConnectionMode::Disconnected;
    }
}

#[test]
fn a_second_read_outside_can_finds_the_same_codes() {
    for protocol in ['1', '2', '3', '4', '5'] {
        let session = Session::open(Vehicle {
            protocol,
            mode_03: "43 01 71 03 00 00 00",
            ..Vehicle::default()
        });
        for read in 1..=2 {
            let codes = session.read_codes();
            let expected = vec!["P0171".to_string(), "P0300".to_string()];
            assert_eq!(codes, Ok(expected), "protocol {protocol}, read {read}");
        }
    }
}

#[test]
fn silence_outside_can_is_healthy_only_while_the_vehicle_answers() {
    let session = Session::open(Vehicle {
        protocol: '3',
        mode_03: NO_DATA,
        ..Vehicle::default()
    });
    assert_eq!(session.read_codes(), Ok(Vec::new()));
    session.vehicle.lock().unwrap().is_ignition_off = true;
    assert!(session.read_codes().is_err(), "ignition switched off");
}

#[test]
fn a_secondary_ecu_without_code_does_not_replace_the_engine_answer() {
    for mode_03 in ["CAN ERROR", "43 02 01 71\r<RX ERROR", NO_DATA] {
        let session = Session::open(Vehicle {
            protocol: '6',
            mode_03,
            uds_at_75d: "765 03 59 02 FF",
            ..Vehicle::default()
        });
        let codes = session.read_codes();
        assert_ne!(codes, Ok(Vec::new()), "Mode 03 answered {mode_03:?}");
    }
}

#[test]
fn a_29_bit_vehicle_gets_its_own_broadcast_header_back() {
    let session = Session::open(Vehicle {
        protocol: '7',
        mode_03: "43 01 01 71",
        ..Vehicle::default()
    });
    for read in 1..=2 {
        let codes = session.read_codes();
        assert_eq!(codes, Ok(vec!["P0171".to_string()]), "read {read}");
    }
    let vehicle = session.vehicle.lock().unwrap();
    let has_11_bit_header = vehicle
        .received
        .iter()
        .any(|sent| sent.starts_with("ATSH7"));
    assert!(!has_11_bit_header, "{:?}", vehicle.received);
}

#[test]
fn a_clone_that_hides_its_protocol_still_reads_the_other_ecus() {
    for refused in [
        &["ATDPN"][..],
        &["ATDPN", "ATH"][..],
        &["ATDPN", "ATSP"][..],
    ] {
        for protocol in ['6', '8'] {
            let session = Session::open(Vehicle {
                protocol,
                refused,
                mode_03: "43 00",
                uds_at_75d: "765 07 59 02 FF 40 35 00 08",
                ..Vehicle::default()
            });
            let expected = Ok(vec!["C0035".to_string()]);
            assert_eq!(session.read_codes(), expected, "{protocol} {refused:?}");
        }
    }
}

#[test]
fn silence_is_never_healthy_when_the_protocol_is_can_or_unknown() {
    for refused in [&["ATDPN"][..], &["ATDPN", "ATH", "ATSP"][..]] {
        let session = Session::open(Vehicle {
            protocol: '6',
            refused,
            mode_03: NO_DATA,
            ..Vehicle::default()
        });
        assert!(session.read_codes().is_err(), "{refused:?}");
    }
}

#[test]
fn a_hidden_protocol_outside_can_never_gets_a_can_header() {
    for refused in [&["ATDPN"][..], &["ATDPN", "ATSP"][..]] {
        let session = Session::open(Vehicle {
            protocol: '3',
            refused,
            mode_03: "43 01 71 03 00 00 00",
            ..Vehicle::default()
        });
        for read in 1..=2 {
            let expected = vec!["P0171".to_string(), "P0300".to_string()];
            assert_eq!(
                session.read_codes(),
                Ok(expected),
                "{refused:?}, read {read}"
            );
        }
        let vehicle = session.vehicle.lock().unwrap();
        assert_eq!(vehicle.header, None, "{refused:?}");
    }
}
