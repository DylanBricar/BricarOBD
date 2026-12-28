use super::*;
use crate::models::DtcStatus;

#[test]
fn test_decode_dtc_bytes_powertrain() {
    // P0001: Fuel Volume Regulator Control Circuit Open
    // Prefix P = 0x0, digit1 = 0, digit2 = 0, rest = 0x01
    let code = decode_dtc_bytes(0x00, 0x01);
    assert_eq!(code, "P0001");

    // P0200: Injector Circuit Malfunction
    let code = decode_dtc_bytes(0x02, 0x00);
    assert_eq!(code, "P0200");

    // P0ABC
    let code = decode_dtc_bytes(0x0A, 0xBC);
    assert_eq!(code, "P0ABC");
}

#[test]
fn test_decode_dtc_bytes_chassis() {
    // C-codes (Chassis) have prefix bit = 01
    // C0001
    let code = decode_dtc_bytes(0x40, 0x01);
    assert_eq!(code, "C0001");

    // C0234
    let code = decode_dtc_bytes(0x42, 0x34);
    assert_eq!(code, "C0234");
}

#[test]
fn test_decode_dtc_bytes_body() {
    // B-codes (Body) have prefix bit = 10
    // B0001
    let code = decode_dtc_bytes(0x80, 0x01);
    assert_eq!(code, "B0001");

    // B0ABC
    let code = decode_dtc_bytes(0x8A, 0xBC);
    assert_eq!(code, "B0ABC");
}

#[test]
fn test_decode_dtc_bytes_network() {
    // U-codes (Network) have prefix bits 7:6 = 11
    // digit1 = bits 5:4 (gives 0-3)
    // digit2 = bits 3:0 (gives 0-F as hex)
    // "U0001" = (0xC0, 0x01) → U + 0 + 0 + 01 = U0001
    let code = decode_dtc_bytes(0xC0, 0x01);
    assert_eq!(code, "U0001");

    // "U0ABC" = (0xC0 | 0x0A = 0xCA, 0xBC) → U + 0 + A + BC = U0ABC
    let code = decode_dtc_bytes(0xCA, 0xBC);
    assert_eq!(code, "U0ABC");
}

#[test]
fn test_parse_dtc_response_multiple_codes() {
    // Typical Mode 03 response: "43 01 23 04 56 00 00"
    // 43 = mode + 0x40, 01 23 = first DTC, 04 56 = second DTC, 00 00 = padding
    let response = "43 01 23 04 56 00 00";
    let dtcs = parse_dtc_response(response, DtcStatus::Active, "mode03", "en");

    assert_eq!(dtcs.len(), 2);
    assert_eq!(dtcs[0].code, "P0123");
    assert_eq!(dtcs[0].source, "mode03");

    assert_eq!(dtcs[1].code, "P0456");
}

#[test]
fn test_parse_dtc_response_single_code() {
    let response = "43 01 23";
    let dtcs = parse_dtc_response(response, DtcStatus::Active, "mode03", "en");

    assert_eq!(dtcs.len(), 1);
    assert_eq!(dtcs[0].code, "P0123");
}

#[test]
fn test_parse_dtc_response_no_codes() {
    // Empty response or all zeros
    let response = "43 00 00 00 00";
    let dtcs = parse_dtc_response(response, DtcStatus::Active, "mode03", "en");

    assert!(dtcs.is_empty());
}

#[test]
fn test_parse_dtc_response_no_data() {
    // Response too short
    let response = "43";
    let dtcs = parse_dtc_response(response, DtcStatus::Active, "mode03", "en");

    assert!(dtcs.is_empty());
}

#[test]
fn test_parse_dtc_response_empty() {
    let response = "";
    let dtcs = parse_dtc_response(response, DtcStatus::Active, "mode03", "en");

    assert!(dtcs.is_empty());
}

#[test]
fn test_parse_dtc_response_pending() {
    let response = "47 12 34 56 78";
    let dtcs = parse_dtc_response(response, DtcStatus::Pending, "mode07", "en");

    assert_eq!(dtcs.len(), 2);
}

#[test]
fn test_decode_dtc_bytes_all_prefixes() {
    // Test each prefix combination
    let p_code = decode_dtc_bytes(0x00, 0x01); // P-code
    assert!(p_code.starts_with('P'));

    let c_code = decode_dtc_bytes(0x40, 0x01); // C-code
    assert!(c_code.starts_with('C'));

    let b_code = decode_dtc_bytes(0x80, 0x01); // B-code
    assert!(b_code.starts_with('B'));

    let u_code = decode_dtc_bytes(0xC0, 0x01); // U-code
    assert!(u_code.starts_with('U'));
}

#[test]
fn test_get_dtc_description() {
    // Test that description lookup doesn't panic on missing codes
    let desc = get_dtc_description("P0000", "en");
    assert!(!desc.is_empty());

    let unknown_desc = get_dtc_description("PXXXX", "en");
    assert!(!unknown_desc.is_empty()); // Fallback message
}

#[test]
fn test_parse_dtc_response_mixed_codes() {
    // Test with different DTC types (P, C, B, U codes)
    let response = "43 00 01 40 02 80 03 C0 04";
    let dtcs = parse_dtc_response(response, DtcStatus::Active, "mode03", "en");

    assert_eq!(dtcs.len(), 4);
    assert!(dtcs[0].code.starts_with('P'));
    assert!(dtcs[1].code.starts_with('C'));
    assert!(dtcs[2].code.starts_with('B'));
    assert!(dtcs[3].code.starts_with('U'));
}

#[test]
fn test_parse_dtc_invalid_hex() {
    // Response with invalid hex (should be filtered out)
    let response = "43 ZZ ZZ";
    let dtcs = parse_dtc_response(response, DtcStatus::Active, "mode03", "en");

    // Should filter out invalid hex and return empty
    assert!(dtcs.is_empty());
}

fn codes(response: &str) -> Vec<String> {
    parse_dtc_response(response, DtcStatus::Active, "mode03", "en")
        .into_iter()
        .map(|dtc| dtc.code)
        .collect()
}

#[test]
fn can_code_count_is_not_read_as_a_code() {
    assert_eq!(codes("43 02 01 23 04 56"), ["P0123", "P0456"]);
    assert_eq!(codes("7E8 04 43 01 03 01 AA AA AA"), ["P0301"]);
    assert_eq!(codes("7E80443010301"), ["P0301"]);
    assert_eq!(codes("7E8 02 43 00 AA AA AA AA AA"), Vec::<String>::new());
}

#[test]
fn codes_split_over_several_frames_are_all_read() {
    let expected = ["P0123", "P0456", "P0200", "P0300"];
    assert_eq!(
        codes("7E8 10 0A 43 04 01 23 04 56\n7E8 21 02 00 03 00 AA AA AA"),
        expected
    );
    assert_eq!(
        codes("00A\n0: 43 04 01 23 04 56\n1: 02 00 03 00 AA AA AA"),
        expected
    );
}

#[test]
fn a_missing_frame_never_invents_a_code() {
    assert_eq!(
        codes("7E8 10 0A 43 04 01 23 04 56\n7E8 22 02 00 03 00 AA AA AA"),
        ["P0123", "P0456"]
    );
}

#[test]
fn code_keeps_the_can_identifier_of_its_ecu() {
    let dtcs = parse_dtc_response("7E9 04 43 01 07 00", DtcStatus::Active, "mode03", "en");
    assert_eq!(dtcs[0].ecu_context.as_deref(), Some("7E9"));
}

#[test]
fn uds_codes_are_rebuilt_without_frame_counters_or_padding() {
    let response = "7E8 10 0F 59 02 FF 01 23 11\n\
                    7E8 21 09 04 56 00 04 C1 00\n\
                    7E8 22 87 50 AA AA AA AA AA";
    let dtcs = parse_uds_dtc_response(response, 0x02, "UDS", "en");
    let found: Vec<_> = dtcs
        .iter()
        .map(|dtc| (dtc.code.as_str(), dtc.status.clone()))
        .collect();
    assert_eq!(
        found,
        [
            ("P0123-11", DtcStatus::Active),
            ("P0456", DtcStatus::Pending)
        ]
    );
}
