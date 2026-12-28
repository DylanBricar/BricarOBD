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

#[test]
fn nobody_is_told_to_measure_an_airbag() {
    for (code, tips) in DTC_REPAIR_TIPS.iter() {
        for check in tips.quick_check.iter().flat_map(HashMap::values) {
            let check = check.to_lowercase();
            let about_airbag = check.contains("airbag");
            assert!(
                !(about_airbag && check.contains("multim")),
                "{code}: {check}"
            );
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
