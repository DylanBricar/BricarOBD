use super::*;

fn payloads(response: &str, marker: &[u8]) -> Vec<Vec<u8>> {
    assemble(response, marker)
        .into_iter()
        .map(|message| message.payload)
        .collect()
}

#[test]
fn single_frame_padding_is_dropped() {
    assert_eq!(
        payloads("7E8 04 43 01 03 01 AA AA AA", &[0x43]),
        vec![vec![0x43, 0x01, 0x03, 0x01]]
    );
}

#[test]
fn every_way_to_print_a_header_gives_the_same_payload() {
    for line in [
        "7E8 04 41 0C 1A F8",
        "7E804410C1AF8",
        "18DAF110 04 41 0C 1A F8",
        "18 DA F1 10 04 41 0C 1A F8",
        "18DAF11004410C1AF8",
        "41 0C 1A F8",
        "410C1AF8",
        "48 6B 10 41 0C 1A F8 C4",
        "84 F1 10 41 0C 1A F8 C4",
    ] {
        assert_eq!(
            payloads(line, &[0x41, 0x0C]),
            vec![vec![0x41, 0x0C, 0x1A, 0xF8]],
            "{line}"
        );
    }
}

#[test]
fn interleaved_ecus_are_rebuilt_separately() {
    let response = "7E8 10 0A 43 04 01 23 04 56\n\
                    7E9 10 0A 43 04 07 00 07 01\n\
                    7E8 21 02 00 03 00 AA AA AA\n\
                    7E9 21 07 02 07 03 AA AA AA";
    let messages = assemble(response, &[0x43]);
    assert_eq!(messages.len(), 2);
    assert!(messages.iter().all(|message| message.complete));
    assert_eq!(messages[0].header.as_deref(), Some("7E8"));
    assert_eq!(
        messages[0].payload,
        [0x43, 0x04, 0x01, 0x23, 0x04, 0x56, 0x02, 0x00, 0x03, 0x00]
    );
    assert_eq!(messages[1].payload[8..], [0x07, 0x03]);
}

#[test]
fn headers_off_segments_are_joined_and_trimmed() {
    let response = "00A\n0: 43 04 01 23 04 56\n1: 02 00 03 00 00 00 00";
    let messages = assemble(response, &[0x43]);
    assert_eq!(messages.len(), 1);
    assert!(messages[0].complete);
    assert_eq!(messages[0].payload.len(), 10);
}

#[test]
fn headers_off_overlapping_ecus_are_not_trusted() {
    let response = "00A\n00A\n0: 43 04 01 23 04 56\n0: 43 04 07 00 07 01\n1: 02 00 03 00";
    assert!(assemble(response, &[0x43])
        .iter()
        .all(|message| !message.complete));
}

#[test]
fn a_missing_or_repeated_frame_makes_the_message_incomplete() {
    for response in [
        "7E8 10 14 49 02 01 56 46 33",
        "7E8 10 14 49 02 01 56 46 33\n7E8 22 5A 36 4A 53 30 30 30",
        "7E8 10 14 49 02 01 56 46 33\n7E8 21 4C 43 42\n7E8 21 4C 43 42",
        "014\n0: 49 02 01 56 46 33\n2: 5A 36 4A 53 30 30 30",
    ] {
        let messages = assemble(response, &[0x49, 0x02]);
        assert_eq!(messages.len(), 1, "{response}");
        assert!(!messages[0].complete, "{response}");
    }
}

#[test]
fn a_length_byte_that_looks_like_a_frame_type_is_read_as_a_length() {
    let response = "7E8 10 10 62 F1 90 41 42 43\n7E8 21 44 45 46 47 48 49 4A\n7E8 22 4B 4C 4D 00";
    let messages = assemble(response, &[0x62, 0xF1, 0x90]);
    assert!(messages[0].complete);
    assert_eq!(&messages[0].payload[3..], b"ABCDEFGHIJKLM");
}

#[test]
fn corrupted_text_is_never_decoded_and_never_panics() {
    for response in [
        "é1 0C 1A F8",
        "41é0C1AF8",
        "7éé064100",
        "€€€",
        "+1 0C",
        ":",
        "0:",
        "é: 41",
        "7E8",
        "7E8 10",
        "7E8 21 00",
        "",
        "\n\n",
    ] {
        assert!(assemble(response, &[0x41]).is_empty(), "{response:?}");
    }
    let messages = assemble("41 0C 1A #8", &[0x41, 0x0C]);
    assert!(!messages[0].complete);
}

#[test]
fn refusal_is_found_behind_a_header_but_not_inside_data() {
    assert_eq!(negative_response_code("7E8 03 7F 22 31", 0x22), Some(0x31));
    assert_eq!(negative_response_code("7F 04 22", 0x04), Some(0x22));
    assert_eq!(
        negative_response_code("7E8 06 62 20 60 7F 22 31", 0x22),
        None
    );
}
