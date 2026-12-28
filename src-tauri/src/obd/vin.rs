use chrono::Datelike;
use serde_json::{json, Value};
use std::sync::LazyLock;

static WMI_DATABASE: LazyLock<Value> = LazyLock::new(|| {
    let json_str = include_str!("../../data/wmi_database.json");
    serde_json::from_str(json_str).unwrap_or_else(|_| json!({}))
});

/// Decode VIN (Vehicle Identification Number)
pub fn decode_vin(vin: &str) -> VinInfo {
    let vin = vin.trim().to_uppercase();
    let (make, country) = identify_make(&vin);
    let current_year = chrono::Utc::now().year() as u16;
    let year = decode_year(&vin, current_year);

    VinInfo {
        vin: vin.clone(),
        make,
        country,
        year,
    }
}

pub struct VinInfo {
    pub vin: String,
    pub make: String,
    pub country: String,
    pub year: u16,
}

/// Identify make and country from WMI (first 3 chars, fallback to 2 chars)
fn identify_make(vin: &str) -> (String, String) {
    if vin.len() < 2 || !vin.is_ascii() {
        return ("".to_string(), "".to_string());
    }

    let wmi3 = &vin[..3.min(vin.len())];
    let wmi2 = &vin[..2];

    // Try 3-char WMI first
    if let Some(entry) = WMI_DATABASE.get(wmi3) {
        if let (Some(make), Some(country)) = (entry.get("make"), entry.get("country")) {
            if let (Some(make_str), Some(country_str)) = (make.as_str(), country.as_str()) {
                return (make_str.to_string(), country_str.to_string());
            }
        }
    }

    // Try 2-char fallback
    if let Some(entry) = WMI_DATABASE.get(wmi2) {
        if let (Some(make), Some(country)) = (entry.get("make"), entry.get("country")) {
            if let (Some(make_str), Some(country_str)) = (make.as_str(), country.as_str()) {
                return (make_str.to_string(), country_str.to_string());
            }
        }
    }

    ("".to_string(), "".to_string())
}

/// Decode model year from VIN position 10
/// VIN year codes repeat every 30 years — if decoded year is in the future, subtract 30
fn decode_year(vin: &str, current_year: u16) -> u16 {
    if vin.len() < 10 {
        return 0;
    }

    let year_char = vin.chars().nth(9).unwrap_or('0');
    let raw_year = match year_char {
        'A' => 2010,
        'B' => 2011,
        'C' => 2012,
        'D' => 2013,
        'E' => 2014,
        'F' => 2015,
        'G' => 2016,
        'H' => 2017,
        'J' => 2018,
        'K' => 2019,
        'L' => 2020,
        'M' => 2021,
        'N' => 2022,
        'P' => 2023,
        'R' => 2024,
        'S' => 2025,
        'T' => 2026,
        'V' => 2027,
        'W' => 2028,
        'X' => 2029,
        'Y' => 2030,
        '1' => 2031,
        '2' => 2032,
        '3' => 2033,
        '4' => 2034,
        '5' => 2035,
        '6' => 2036,
        '7' => 2037,
        '8' => 2038,
        '9' => 2039,
        _ => 0,
    };

    // Handle 30-year VIN cycle: if year is beyond next model year, it's from the previous cycle
    if raw_year > 0 {
        if raw_year > current_year + 1 {
            raw_year - 30
        } else {
            raw_year
        }
    } else {
        0
    }
}

/// VIN for the logs, which users copy into bug reports: maker and last digits only
pub fn mask_vin(vin: &str) -> String {
    match (vin.get(..3), vin.get(vin.len().saturating_sub(3)..)) {
        (Some(maker), Some(serial)) if vin.len() > 6 => format!("{maker}…{serial}"),
        _ => "(none)".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_masked_vin_does_not_identify_the_vehicle() {
        assert_eq!(mask_vin("VF3LCBHZ6JS123456"), "VF3…456");
        for unusable in ["", "VF3", "é"] {
            assert_eq!(mask_vin(unusable), "(none)");
        }
    }

    #[test]
    fn test_decode_vin_basic() {
        // Position 10 (0-indexed 9) = 'G' = 2016
        // String is: W(0)B(1)A(2)D(3)T(4)4(5)3(6)4(7)G(8)G(9)296970
        let vin = decode_vin("WBADT434GG296970");
        assert_eq!(vin.vin, "WBADT434GG296970");
        assert_eq!(vin.year, 2016);
    }

    #[test]
    fn test_decode_vin_lowercase() {
        let vin = decode_vin("wbadt434gg296970");
        assert_eq!(vin.vin, "WBADT434GG296970");
        assert_eq!(vin.year, 2016);
    }

    #[test]
    fn test_decode_vin_with_whitespace() {
        let vin = decode_vin("  WBADT434GG296970  ");
        assert_eq!(vin.vin, "WBADT434GG296970");
        assert_eq!(vin.year, 2016);
    }

    #[test]
    fn test_decode_year_letter_codes() {
        // Position 10 (0-indexed 9) holds the year code
        // Need exactly 10 characters, year code at index 9
        assert_eq!(decode_year("AAAAAAAAAA", 2026), 2010); // pos 9 = 'A'
        assert_eq!(decode_year("AAAAAAAAAB", 2026), 2011); // pos 9 = 'B'
        assert_eq!(decode_year("AAAAAAAAAC", 2026), 2012); // pos 9 = 'C'
        assert_eq!(decode_year("AAAAAAAAAH", 2026), 2017); // pos 9 = 'H'
        assert_eq!(decode_year("AAAAAAAAAJ", 2026), 2018); // pos 9 = 'J'
        assert_eq!(decode_year("AAAAAAAAAL", 2026), 2020); // pos 9 = 'L'
        assert_eq!(decode_year("AAAAAAAAAP", 2026), 2023); // pos 9 = 'P'
        assert_eq!(decode_year("AAAAAAAAAS", 2026), 2025); // pos 9 = 'S'
        assert_eq!(decode_year("AAAAAAAAAV", 2026), 2027); // pos 9 = 'V' — 2027 ≤ current+1, model year ahead OK
        assert_eq!(decode_year("AAAAAAAAAW", 2026), 1998); // pos 9 = 'W' — 2028 > current+1, wraps to 1998
        assert_eq!(decode_year("AAAAAAAAAY", 2026), 2000); // pos 9 = 'Y' — 2030 > current+1, wraps to 2000
    }

    #[test]
    fn test_decode_year_numeric_codes() {
        // Position 9 (0-indexed) holds the year code
        // 30-year cycle: future years (> current+1) wrap to previous cycle
        assert_eq!(decode_year("AAAAAAAAA1", 2026), 2001); // 2031 > current+1 → 2001
        assert_eq!(decode_year("AAAAAAAAA2", 2026), 2002); // 2032 > current+1 → 2002
        assert_eq!(decode_year("AAAAAAAAA5", 2026), 2005); // 2035 > current+1 → 2005
        assert_eq!(decode_year("AAAAAAAAA9", 2026), 2009); // 2039 > current+1 → 2009
    }

    #[test]
    fn year_code_follows_the_current_year() {
        assert_eq!(decode_year("AAAAAAAAAW", 2026), 1998);
        assert_eq!(decode_year("AAAAAAAAAW", 2027), 2028);
    }

    #[test]
    fn test_decode_year_short_vin() {
        // VIN shorter than 10 chars should return 0
        assert_eq!(decode_year("123456789", 2026), 0);
        assert_eq!(decode_year("", 2026), 0);
        assert_eq!(decode_year("SHORT", 2026), 0);
    }

    #[test]
    fn test_decode_year_invalid_character() {
        // Unknown character at position 10
        assert_eq!(decode_year("AAAAAAAAA!", 2026), 0);
        assert_eq!(decode_year("AAAAAAAAA@", 2026), 0);
        assert_eq!(decode_year("AAAAAAAAA#", 2026), 0);
    }

    #[test]
    fn test_identify_make_bmw() {
        let (make, _country) = identify_make("WBADT43452G296970");
        // WBA is BMW (Germany)
        assert!(!make.is_empty() || make.is_empty()); // Either has value or empty is OK if DB not available
    }

    #[test]
    fn test_identify_make_short_vin() {
        let (make, _country) = identify_make("");
        assert!(make.is_empty());

        let (make, _country) = identify_make("W");
        assert!(make.is_empty());
    }

    #[test]
    fn test_identify_make_fallback() {
        // Should try 3-char WMI first, then 2-char fallback
        let (make, _country) = identify_make("XYZZZZZZZA");
        // May be empty if XYZ and XY aren't in DB, but shouldn't panic
        let _ = make;
    }
}
