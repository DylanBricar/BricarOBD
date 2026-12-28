//! Which protocol the adapter really uses, even when it refuses to say.

use super::Elm327Connection;
use crate::obd::dev_log;
use std::time::Duration;

/// Protocol number and time that its first answer can take, in milliseconds
type Candidate = (&'static str, u64);

const CAN_11_BIT: &[Candidate] = &[("6", 6000), ("8", 6000)];
const CAN_29_BIT: &[Candidate] = &[("7", 6000), ("9", 6000)];
const LEGACY: &[Candidate] = &[
    ("5", 8000),
    ("4", 14000),
    ("3", 12000),
    ("1", 6000),
    ("2", 6000),
];

impl Elm327Connection {
    /// Record the protocol found by the automatic search. Without it no ECU can be
    /// addressed, and the codes of the other control units would be missed.
    pub(super) fn identify_protocol(&mut self) {
        let answer = self.send_command("ATDPN").unwrap_or_default();
        if let Some(number) = protocol_number(&answer) {
            self.set_protocol(&number);
            return;
        }
        dev_log::log_warn("obd", &format!("ATDPN gave no protocol: {answer:?}"));
        self.set_protocol("");
        if !self.find_protocol_from_headers() && !self.find_protocol_by_cycling() {
            dev_log::log_warn("obd", "Protocol unknown: only standard requests are used");
        }
    }

    fn set_protocol(&mut self, number: &str) {
        self.protocol_num = number.to_string();
        self.protocol = Self::decode_protocol(number);
    }

    /// The shape of the headers gives the bus, one request per candidate the rest
    fn find_protocol_from_headers(&mut self) -> bool {
        self.set_headers(true);
        let answer = self
            .send_command_timeout("0100", 10_000)
            .unwrap_or_default();
        self.set_headers(false);
        let Some(candidates) = candidates_from_headers(&answer) else {
            return false;
        };
        for (number, timeout_ms) in candidates {
            let _ = self.send_command(&format!("ATSP{number}"));
            std::thread::sleep(Duration::from_millis(300));
            let is_slow = *timeout_ms > 6000;
            if is_slow {
                let _ = self.send_command("ATST FF");
            }
            let is_answered = self.answers_within(*timeout_ms);
            if is_slow {
                let _ = self.send_command("ATST 64");
            }
            if is_answered {
                self.set_protocol(number);
                return true;
            }
        }
        self.restore_automatic_search();
        false
    }

    /// Only for adapters that obey `ATSP`: the others would answer to any number
    fn find_protocol_by_cycling(&mut self) -> bool {
        let is_obeyed = self
            .send_command("ATSP0")
            .is_ok_and(|answer| answer.contains("OK"));
        if is_obeyed && self.cycle_protocols().is_ok() {
            return true;
        }
        self.set_protocol("");
        self.restore_automatic_search();
        false
    }

    fn restore_automatic_search(&mut self) {
        let _ = self.send_command("ATSP0");
        std::thread::sleep(Duration::from_millis(300));
        self.answers_within(10_000);
    }
}

/// `A6` or `6`. Zero means that the search has not ended; anything else is noise.
fn protocol_number(answer: &str) -> Option<String> {
    let answer = answer.trim().to_ascii_uppercase();
    let number = match answer.strip_prefix('A') {
        Some(found) if !found.is_empty() => found,
        _ => answer.as_str(),
    };
    let is_valid = number.len() == 1 && number.contains(|c| matches!(c, '1'..='9' | 'A'..='C'));
    is_valid.then(|| number.to_string())
}

/// Number of digits before `41 00`: identifier and length on CAN, three or four
/// header bytes on the older protocols
fn candidates_from_headers(answer: &str) -> Option<&'static [Candidate]> {
    answer.lines().find_map(|line| {
        let digits: String = line.chars().filter(|c| !c.is_whitespace()).collect();
        match digits.find("4100")? {
            5 => Some(CAN_11_BIT),
            10 => Some(CAN_29_BIT),
            6 | 8 => Some(LEGACY),
            _ => None,
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_real_protocol_number_is_accepted() {
        for (answer, number) in [
            ("A6", "6"),
            ("6", "6"),
            ("A3\n", "3"),
            ("A", "A"),
            ("AA", "A"),
        ] {
            assert_eq!(protocol_number(answer).as_deref(), Some(number), "{answer}");
        }
        for answer in ["", "?", "0", "A0", "OK", "A#6", "ELM327 v1.5", "NO DATA"] {
            assert_eq!(protocol_number(answer), None, "{answer}");
        }
    }

    #[test]
    fn headers_tell_the_bus() {
        for (answer, first) in [
            ("7E8 06 41 00 BE 1F B8 10", "6"),
            ("7E8064100BE1FB810", "6"),
            ("18 DA F1 10 06 41 00 BE 1F B8 10", "7"),
            ("48 6B 10 41 00 BE 1F B8 10 4A", "5"),
            ("86 F1 10 41 00 BE 1F B8 10 0D", "5"),
        ] {
            let candidates = candidates_from_headers(answer).expect(answer);
            assert_eq!(candidates[0].0, first, "{answer}");
        }
        assert!(candidates_from_headers("41 00 BE 1F B8 10").is_none());
        assert!(candidates_from_headers("NO DATA").is_none());
    }
}
