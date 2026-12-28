use super::*;

fn text(code: &str, lang: &str) -> String {
    get_dtc_description(code, lang)
}

/// Codes that were shifted by one line, or named another part, in one language.
#[test]
fn generic_codes_name_the_same_fault_in_both_languages() {
    for (code, en, fr) in [
        (
            "P0151",
            "O2 Sensor Circuit Low",
            "Sonde lambda — tension basse",
        ),
        ("P0171", "Too Lean", "trop pauvre"),
        ("P0172", "Too Rich", "trop riche"),
        ("P0175", "Too Rich (Bank 2)", "trop riche (Banc 2)"),
        ("P0217", "Over Temperature", "Surchauffe du moteur"),
        ("P0261", "Cylinder 1 Injector", "Cylindre 1"),
        ("P0299", "Underboost", "suralimentation insuffisante"),
        ("P0524", "Oil Pressure Too Low", "huile moteur trop basse"),
        ("P2002", "Particulate Filter", "Filtre à particules"),
        ("C0035", "Left Front Wheel Speed", "avant gauche"),
    ] {
        assert!(
            text(code, "en").contains(en),
            "{code}: {}",
            text(code, "en")
        );
        assert!(
            text(code, "fr").contains(fr),
            "{code}: {}",
            text(code, "fr")
        );
    }
}

#[test]
fn generic_codes_agree_on_low_high_and_bank() {
    for number in 1..800 {
        let code = format!("P{number:04}");
        let (en, fr) = (text(&code, "en"), text(&code, "fr"));
        for (word_en, word_fr) in [
            ("Circuit Low", "bas"),
            ("Circuit High", "haut"),
            ("Bank 1)", "Banc 1)"),
            ("(Bank 2", "(Banc 2"),
        ] {
            let agree = !en.contains(word_en) || fr.contains(word_fr);
            assert!(agree, "{code}: {en} / {fr}");
        }
    }
}

#[test]
fn an_unknown_code_says_so_instead_of_showing_extraction_debris() {
    for text in DTC_DESCRIPTIONS
        .values()
        .chain(DTC_DESCRIPTIONS_FR.values())
    {
        assert!(
            !text.contains("BitMask") && !text.contains("&quot;"),
            "{text}"
        );
    }
    assert!(text("C0042", "fr").contains("non disponible"));
}

fn quick_checks(tips: &RepairTips) -> Vec<String> {
    tips.quick_check
        .iter()
        .flat_map(HashMap::values)
        .map(|text| text.to_lowercase())
        .collect()
}

fn contains_any(text: &str, words: &[&str]) -> bool {
    words.iter().any(|word| text.contains(word))
}

/// The description decides: a tip can be wrong about the part it talks about.
fn is_restraint(code: &str) -> bool {
    let description = text(code, "en").to_lowercase();
    code.starts_with("B00")
        || (!code.starts_with('P')
            && !description.contains("motor stalled")
            && !description.contains("air suspension")
            && contains_any(
                &description,
                &[
                    "air bag",
                    "safetybag",
                    "airbag",
                    "seat belt",
                    "seatbelt",
                    "buckle",
                    "pretens",
                    "pre-ten",
                    "restraint",
                    "crash",
                    "collision",
                    "occupant",
                    "occupied",
                    "squib",
                    "inflator",
                    "child seat",
                    "satellite",
                    "rollover",
                    "roll over",
                ],
            ))
}

fn is_high_voltage(code: &str) -> bool {
    let description = text(code, "en").to_lowercase();
    ["P0A", "P0B", "P0C", "P0D"]
        .iter()
        .any(|range| code.starts_with(range))
        || contains_any(
            &description,
            &[
                "hybrid",
                "traction bat",
                "traction motor",
                "battery pack",
                "inverter",
                "igbt",
                "cell voltage",
                "hv/ev",
                "hv battery",
                "electric vehicle",
                "dc-dc",
                "dc/dc",
                "insulation",
                "cell short",
                "charging circuit error",
                "bms",
                "li-ion battery",
                "battery energy control",
                "external charging",
            ],
        )
}

fn assert_only_professionals(class: fn(&str) -> bool, warnings: &[&str], minimum: usize) {
    let mut count = 0;
    for (code, tips) in DTC_REPAIR_TIPS.iter().filter(|(code, _)| class(code)) {
        count += 1;
        for check in quick_checks(tips) {
            assert!(contains_any(&check, warnings), "{code}: {check}");
            let hands_on = [
                "multim",
                "disconnect ",
                "débrancher ",
                "test the ",
                "tester ",
            ];
            assert!(!contains_any(&check, &hands_on), "{code}: {check}");
        }
    }
    assert!(count >= minimum, "only {count} codes in this class");
}

#[test]
fn restraint_codes_only_send_to_a_professional() {
    for code in [
        "B0050", "B0090", "B1030", "B2225", "B2432", "B2439", "B2582",
    ] {
        assert!(is_restraint(code), "{code}");
    }
    assert_only_professionals(is_restraint, &["it can deploy", "peut se déclencher"], 150);
}

#[test]
fn high_voltage_codes_warn_before_anything_else() {
    for code in ["P0A0A", "P0AA6", "P0A80", "C18D4"] {
        assert!(is_high_voltage(code), "{code}");
    }
    assert_only_professionals(is_high_voltage, &["risk of death", "danger de mort"], 400);
}

#[test]
fn a_warning_names_the_danger_of_the_faulty_part() {
    const AIRBAG: &[&str] = &["it can deploy", "peut se déclencher"];
    const BRAKES: &[&str] = &["the brakes or the steering", "le freinage ou la direction"];
    const COMPRESSED_AIR: &[&str] = &["never open an air line", "aucun raccord d'air"];
    let mut checked = 0;
    for (code, tips) in DTC_REPAIR_TIPS.iter() {
        let description = text(code, "en").to_lowercase();
        let expected = if description.contains("air suspension") {
            COMPRESSED_AIR
        } else if contains_any(&description, &["booster", "parking brake control module"])
            && !code.starts_with('B')
        {
            BRAKES
        } else {
            continue;
        };
        checked += 1;
        for check in quick_checks(tips) {
            assert!(contains_any(&check, expected), "{code}: {check}");
            assert!(!contains_any(&check, AIRBAG), "{code}: {check}");
        }
    }
    assert!(checked >= 110, "only {checked} codes");
}

/// "Measure nothing" followed by "test with a multimeter" would cancel the warning.
#[test]
fn a_do_not_touch_warning_stands_alone() {
    const DO_NOT_TOUCH: &[&str] = &[
        "risk of death",
        "danger de mort",
        "it can deploy",
        "peut se déclencher",
    ];
    const HANDS_ON: &[&str] = &[
        "multim",
        "check",
        "test",
        "inspect",
        "measure",
        "verify",
        "disconnect",
        "replace",
        "clean",
        "vérifi",
        "mesurer",
        "débrancher",
        "remplacer",
        "nettoyer",
        "contrôler",
    ];
    const WARNINGS: &[&str] = &[
        "do not touch, unplug or measure",
        "do not test, unplug or measure",
        "have it checked by a professional",
        "ne testez, ne débranchez et ne mesurez",
        "faites contrôler le véhicule",
        "faites-le contrôler",
    ];
    for (code, tips) in DTC_REPAIR_TIPS.iter() {
        for check in quick_checks(tips) {
            if !contains_any(&check, DO_NOT_TOUCH) {
                continue;
            }
            let rest = WARNINGS
                .iter()
                .fold(check.clone(), |rest, warning| rest.replace(warning, ""));
            assert!(!contains_any(&rest, HANDS_ON), "{code}: {check}");
        }
    }
}

#[test]
fn no_tip_suggests_a_dangerous_procedure() {
    const FORBIDDEN: &[&str] = &[
        "spray",
        "carb cleaner",
        "aérosol",
        "pulvéris",
        "start fluid",
        "under the car",
        "under the vehicle",
        "sous la voiture",
        "sous le véhicule",
        "fuel pressure with",
        "rail pressure with",
        "pression carburant",
        "pression de la rampe avec",
        "injector returns",
        "retours injecteurs",
        "disconnect steering",
        "débrancher la direction",
        "disconnect cooling circuit",
        "débrancher le circuit de refroidissement",
    ];
    for (code, tips) in DTC_REPAIR_TIPS.iter() {
        for check in quick_checks(tips) {
            // Reading an electrical sensor does not open the circuit.
            let check = check.replace("capteur de pression carburant", "");
            assert!(!contains_any(&check, FORBIDDEN), "{code}: {check}");
            let has_coolant =
                contains_any(&check, &["coolant level", "liquide de refroidissement"]);
            let is_cold = contains_any(&check, &["cold engine", "moteur froid"]);
            assert!(!has_coolant || is_cold, "{code}: {check}");
        }
    }
}

#[test]
fn low_oil_pressure_says_to_stop_the_engine() {
    assert!(get_dtc_repair_tips("P0524", "fr")
        .unwrap()
        .contains("Arrêtez le moteur"));
    assert!(get_dtc_repair_tips("P0524", "en")
        .unwrap()
        .contains("Stop the engine"));
}
