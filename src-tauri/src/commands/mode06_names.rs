//! Names of the monitors and tests of Mode 06 (SAE J1979 identifiers).

fn pick(lang: &str, fr: String, en: String) -> String {
    if lang == "fr" {
        fr
    } else {
        en
    }
}

/// Bank and sensor of an oxygen sensor monitor: four sensors per bank
fn oxygen_sensor(index: u8, lang: &str) -> String {
    let (bank, sensor) = (index / 4 + 1, index % 4 + 1);
    pick(
        lang,
        format!("banc {bank}, capteur {sensor}"),
        format!("bank {bank}, sensor {sensor}"),
    )
}

fn banked(lang: &str, fr: &str, en: &str, index: u8) -> String {
    let bank = index + 1;
    pick(
        lang,
        format!("{fr}, banc {bank}"),
        format!("{en}, bank {bank}"),
    )
}

fn monitor_name(mid: u8, lang: &str) -> String {
    let plain = |fr: &str, en: &str| pick(lang, fr.to_string(), en.to_string());
    match mid {
        0x01..=0x10 => format!(
            "{}, {}",
            plain("Sonde O2", "O2 sensor"),
            oxygen_sensor(mid - 0x01, lang)
        ),
        0x21..=0x24 => banked(lang, "Catalyseur", "Catalyst", mid - 0x21),
        0x31..=0x34 => banked(lang, "EGR", "EGR", mid - 0x31),
        0x35..=0x38 => banked(lang, "Distribution variable", "VVT", mid - 0x35),
        0x39 => plain(
            "Fuite EVAP (3,8 mm, bouchon ouvert)",
            "EVAP leak (0.150 inch, cap off)",
        ),
        0x3A => plain("Fuite EVAP (2,3 mm)", "EVAP leak (0.090 inch)"),
        0x3B => plain("Fuite EVAP (1 mm)", "EVAP leak (0.040 inch)"),
        0x3C => plain("Fuite EVAP (0,5 mm)", "EVAP leak (0.020 inch)"),
        0x3D => plain("Débit de purge EVAP", "EVAP purge flow"),
        0x41..=0x50 => format!(
            "{}, {}",
            plain("Chauffage de sonde O2", "O2 sensor heater"),
            oxygen_sensor(mid - 0x41, lang)
        ),
        0x61..=0x64 => banked(lang, "Catalyseur chauffé", "Heated catalyst", mid - 0x61),
        0x71..=0x74 => format!(
            "{} {}",
            plain("Air secondaire", "Secondary air"),
            mid - 0x70
        ),
        0x81..=0x84 => banked(lang, "Système de carburant", "Fuel system", mid - 0x81),
        0x85 | 0x86 => banked(
            lang,
            "Pression de suralimentation",
            "Boost pressure",
            mid - 0x85,
        ),
        0x90 | 0x91 => banked(lang, "Piège à NOx", "NOx absorber", mid - 0x90),
        0x98 | 0x99 => banked(lang, "Catalyseur NOx", "NOx catalyst", mid - 0x98),
        0xA1 => plain("Ratés d'allumage, tous cylindres", "Misfire, all cylinders"),
        0xA2..=0xAD => format!(
            "{} {}",
            plain("Ratés d'allumage cylindre", "Misfire cylinder"),
            mid - 0xA1
        ),
        0xB0 | 0xB1 => banked(
            lang,
            "Filtre à particules",
            "Particulate filter",
            mid - 0xB0,
        ),
        _ => pick(
            lang,
            format!("Moniteur {mid:02X}"),
            format!("Monitor {mid:02X}"),
        ),
    }
}

/// Tests with a standard meaning; the others belong to the manufacturer
fn test_name(tid: u8, lang: &str) -> Option<&'static str> {
    let (fr, en) = match tid {
        0x01 => ("seuil riche vers pauvre", "rich to lean threshold"),
        0x02 => ("seuil pauvre vers riche", "lean to rich threshold"),
        0x03 => ("tension basse de mesure", "low voltage for switch time"),
        0x04 => ("tension haute de mesure", "high voltage for switch time"),
        0x05 => (
            "temps de passage riche vers pauvre",
            "rich to lean switch time",
        ),
        0x06 => (
            "temps de passage pauvre vers riche",
            "lean to rich switch time",
        ),
        0x07 => ("tension minimale", "minimum voltage"),
        0x08 => ("tension maximale", "maximum voltage"),
        0x09 => ("temps entre deux transitions", "time between transitions"),
        0x0A => ("période du capteur", "sensor period"),
        0x0B => (
            "moyenne des 10 derniers cycles de conduite",
            "average of the last 10 driving cycles",
        ),
        0x0C => (
            "cycle de conduite actuel ou dernier",
            "current or last driving cycle",
        ),
        _ => return None,
    };
    Some(if lang == "fr" { fr } else { en })
}

/// Name of a CAN result: what is monitored, then which test
pub(crate) fn monitor_test_name(mid: u8, tid: u8, lang: &str) -> String {
    let monitor = monitor_name(mid, lang);
    match test_name(tid, lang) {
        Some(test) => format!("{monitor} — {test}"),
        None => format!("{monitor} — test {tid:02X}"),
    }
}

/// Before CAN, each manufacturer numbers its own tests: no name can be given
pub(crate) fn legacy_test_name(tid: u8, component: u8, lang: &str) -> String {
    pick(
        lang,
        format!("Test constructeur {tid:02X}, composant {component:02X}"),
        format!("Manufacturer test {tid:02X}, component {component:02X}"),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn monitors_are_named_from_the_standard_identifiers() {
        for (mid, tid, name) in [
            (
                0x01,
                0x05,
                "O2 sensor, bank 1, sensor 1 — rich to lean switch time",
            ),
            (0x06, 0x07, "O2 sensor, bank 2, sensor 2 — minimum voltage"),
            (0x21, 0x80, "Catalyst, bank 1 — test 80"),
            (0x3B, 0x80, "EVAP leak (0.040 inch) — test 80"),
            (0x42, 0x81, "O2 sensor heater, bank 1, sensor 2 — test 81"),
            (
                0xA2,
                0x0C,
                "Misfire cylinder 1 — current or last driving cycle",
            ),
            (0xB0, 0x80, "Particulate filter, bank 1 — test 80"),
        ] {
            assert_eq!(monitor_test_name(mid, tid, "en"), name);
        }
    }

    #[test]
    fn french_names_and_unknown_monitors() {
        assert_eq!(
            monitor_test_name(0xA3, 0x0B, "fr"),
            "Ratés d'allumage cylindre 2 — moyenne des 10 derniers cycles de conduite"
        );
        assert_eq!(monitor_test_name(0xF0, 0xF1, "fr"), "Moniteur F0 — test F1");
        assert_eq!(
            legacy_test_name(0x02, 0x01, "fr"),
            "Test constructeur 02, composant 01"
        );
    }
}
