use super::*;

#[test]
fn lines_the_adapter_flags_as_wrong_are_dropped() {
    let cleaned =
        Elm327Connection::clean_response("41 0C 1A F8 <DATA ERROR\n41 0C 1B 00\n7E8 10 <RX ERROR");
    assert_eq!(cleaned, "41 0C 1B 00");
}

#[test]
fn received_bytes_always_become_ascii() {
    assert!((0..=u8::MAX).all(|byte| Elm327Connection::received_char(byte).is_ascii()));
    assert_eq!(Elm327Connection::received_char(b'4'), '4');
}

#[test]
fn an_answer_with_a_damaged_line_is_marked_incomplete() {
    for raw in [
        "7E8 04 43 01 01 23\r7E9 04 43 01 <RX ERROR",
        "43 01 01 23\rBUFFER FULL",
        "43 01 01 23\rSTOPPED",
    ] {
        let answer = Elm327Connection::read_answer("03", raw);
        assert!(crate::obd::frames::is_truncated(&answer), "{raw}");
    }
    assert_eq!(
        Elm327Connection::read_answer("03", "SEARCHING...\r43 01 01 23"),
        "43 01 01 23"
    );
}

#[test]
fn one_unreadable_byte_makes_the_answer_incomplete() {
    for raw in [
        "7E8 04 43 01 01 23\r7#9 04 43 01 03 00",
        "43 01 01 #3",
        "43 01 01 23\r##",
        "43 01 01 2G",
    ] {
        let answer = Elm327Connection::read_answer("03", raw);
        assert!(crate::obd::frames::is_truncated(&answer), "{raw}");
    }
    for (command, raw) in [
        ("03", "7E8 04 43 01 01 23"),
        ("0902", "014\r0: 49 02 01 56 46 33"),
        ("03", "NO DATA"),
        // The protocol number is the last character of this answer
        ("ATDPN", "A#6"),
        ("ATI", "ELM327 v1.5"),
    ] {
        let answer = Elm327Connection::read_answer(command, raw);
        assert!(!crate::obd::frames::is_truncated(&answer), "{raw}");
    }
}

#[test]
fn data_that_follows_a_progress_notice_on_its_line_is_kept() {
    for raw in [
        "SEARCHING...41 00 BE 1F B8 10",
        "SEARCHING...\r41 00 BE 1F B8 10",
        "BUS INIT: ...OK\r41 00 BE 1F B8 10",
        "BUS INIT: OK41 00 BE 1F B8 10",
    ] {
        assert_eq!(
            Elm327Connection::read_answer("0100", raw),
            "41 00 BE 1F B8 10",
            "{raw}"
        );
    }
    for raw in ["SEARCHING...UNABLE TO CONNECT", "BUS INIT: ...ERROR"] {
        assert_eq!(Elm327Connection::read_answer("0100", raw), "", "{raw}");
    }
}

#[test]
fn test_clean_response_filters_searching() {
    let raw = "SEARCHING\n41 0C 10 20\nSEARCHING";
    let cleaned = Elm327Connection::clean_response(raw);
    assert!(!cleaned.contains("SEARCHING"));
    assert!(cleaned.contains("41 0C 10 20"));
}

#[test]
fn test_clean_response_filters_bus_init() {
    let raw = "BUS INIT\n41 0C 10 20";
    let cleaned = Elm327Connection::clean_response(raw);
    assert!(!cleaned.contains("BUS INIT"));
    assert!(cleaned.contains("41 0C 10 20"));
}

#[test]
fn test_clean_response_filters_can_error() {
    let raw = "CAN ERROR\n41 0C 10 20\nCAN ERROR";
    let cleaned = Elm327Connection::clean_response(raw);
    assert!(!cleaned.contains("CAN ERROR"));
    assert!(cleaned.contains("41 0C 10 20"));
}

#[test]
fn test_clean_response_filters_buffer_full() {
    let raw = "BUFFER FULL\nDATA ERROR\n41 0C";
    let cleaned = Elm327Connection::clean_response(raw);
    assert!(!cleaned.contains("BUFFER FULL"));
    assert!(!cleaned.contains("DATA ERROR"));
    assert!(cleaned.contains("41 0C"));
}

#[test]
fn test_clean_response_filters_at_echo() {
    let raw = "ATE0\nOK\nATE1\n41 0C 10 20";
    let cleaned = Elm327Connection::clean_response(raw);
    assert!(!cleaned.contains("ATE0"));
    assert!(!cleaned.contains("ATE1"));
    // OK is kept from AT commands but filtered from data responses
    assert!(cleaned.contains("41 0C 10 20"));
}

#[test]
fn test_clean_response_preserves_no_data() {
    // NO DATA is semantic information — should NOT be filtered
    let raw = "41 0C\nNO DATA\n41 0D";
    let cleaned = Elm327Connection::clean_response(raw);
    assert!(cleaned.contains("NO DATA"));
}

#[test]
fn test_clean_response_removes_empty_lines() {
    let raw = "41 0C 10 20\n\n\n41 0D 05 10\n";
    let cleaned = Elm327Connection::clean_response(raw);
    // Should have two lines, no empties
    let lines: Vec<&str> = cleaned.lines().collect();
    assert_eq!(lines.len(), 2);
    assert!(lines.iter().all(|l| !l.is_empty()));
}

#[test]
fn test_clean_response_normalizes_line_endings() {
    let raw = "41 0C 10 20\r\n41 0D 05 10\r\n";
    let cleaned = Elm327Connection::clean_response(raw);
    assert!(cleaned.contains("41 0C 10 20"));
    assert!(cleaned.contains("41 0D 05 10"));
    assert!(!cleaned.contains("\r"));
}

#[test]
fn test_clean_response_trims_whitespace() {
    let raw = "  41 0C 10 20  \n  41 0D 05 10  ";
    let cleaned = Elm327Connection::clean_response(raw);
    let lines: Vec<&str> = cleaned.lines().collect();
    assert_eq!(lines[0], "41 0C 10 20");
    assert_eq!(lines[1], "41 0D 05 10");
}

#[test]
fn test_clean_response_filters_unable_to_connect() {
    let raw = "UNABLE TO CONNECT\n41 0C 10 20";
    let cleaned = Elm327Connection::clean_response(raw);
    assert!(!cleaned.contains("UNABLE TO CONNECT"));
    assert!(cleaned.contains("41 0C 10 20"));
}

#[test]
fn test_clean_response_filters_bus_busy() {
    let raw = "BUS BUSY\nFB ERROR\n41 0C 10 20";
    let cleaned = Elm327Connection::clean_response(raw);
    assert!(!cleaned.contains("BUS BUSY"));
    assert!(!cleaned.contains("FB ERROR"));
    assert!(cleaned.contains("41 0C 10 20"));
}

#[test]
fn test_clean_response_filters_err() {
    let raw = "ERR\n41 0C 10 20\nERROR";
    let cleaned = Elm327Connection::clean_response(raw);
    assert!(!cleaned.contains("ERR"));
    assert!(cleaned.contains("41 0C 10 20"));
}

#[test]
fn test_clean_response_mixed_noise() {
    let raw = "SEARCHING\nBUS INIT\n41 0C 10 20\nCAN ERROR\nSEARCHING\n\nNO DATA";
    let cleaned = Elm327Connection::clean_response(raw);

    // Should keep valid data and NO DATA
    assert!(cleaned.contains("41 0C 10 20"));
    assert!(cleaned.contains("NO DATA"));

    // Should remove noise
    assert!(!cleaned.contains("SEARCHING"));
    assert!(!cleaned.contains("BUS INIT"));
    assert!(!cleaned.contains("CAN ERROR"));
}

#[test]
fn test_clean_response_empty_input() {
    let raw = "";
    let cleaned = Elm327Connection::clean_response(raw);
    assert!(cleaned.is_empty());
}

#[test]
fn test_clean_response_only_noise() {
    let raw = "SEARCHING\nBUS INIT\nCAN ERROR";
    let cleaned = Elm327Connection::clean_response(raw);
    assert!(cleaned.is_empty());
}

#[test]
fn test_clean_response_question_mark_filtered() {
    let raw = "?\n41 0C 10 20";
    let cleaned = Elm327Connection::clean_response(raw);
    assert!(!cleaned.contains("?"));
    assert!(cleaned.contains("41 0C 10 20"));
}
