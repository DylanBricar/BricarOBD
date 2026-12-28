use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::LazyLock;

use crate::models::{DtcCode, DtcStatus};
use crate::obd::frames::{self, EcuMessage};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RepairTips {
    pub causes: Option<HashMap<String, Vec<String>>>,
    pub quick_check: Option<HashMap<String, String>>,
    pub difficulty: Option<u32>,
}

static DTC_DESCRIPTIONS: LazyLock<HashMap<String, String>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../data/dtc_descriptions.json")).unwrap_or_default()
});

static DTC_DESCRIPTIONS_FR: LazyLock<HashMap<String, String>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../data/dtc_descriptions_fr.json")).unwrap_or_default()
});

static DTC_REPAIR_TIPS: LazyLock<HashMap<String, RepairTips>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../data/dtc_repair_tips.json")).unwrap_or_default()
});

/// Decode DTC from 2-byte raw data
pub fn decode_dtc_bytes(b1: u8, b2: u8) -> String {
    let prefix = match (b1 >> 6) & 0x03 {
        0 => 'P',
        1 => 'C',
        2 => 'B',
        3 => 'U',
        _ => 'P',
    };
    let digit1 = (b1 >> 4) & 0x03;
    let digit2 = b1 & 0x0F;
    format!("{}{}{:X}{:02X}", prefix, digit1, digit2, b2)
}

/// Bytes of the codes in a `43`/`47`/`4A` message, after the service byte.
///
/// CAN answers start with the number of codes; older protocols do not.
fn dtc_code_bytes(message: &EcuMessage) -> &[u8] {
    let data = &message.payload[1..];
    let Some((&count, codes)) = data.split_first() else {
        return data;
    };
    let announced = usize::from(count) * 2;
    if message.multi_frame {
        &codes[..codes.len().min(announced)]
    } else if codes.len() == announced {
        codes
    } else {
        data
    }
}

/// Build one code with its texts in the requested language
pub fn build_dtc(
    code: String,
    base_code: &str,
    status: DtcStatus,
    source: &str,
    lang: &str,
) -> DtcCode {
    let (causes, quick_check, difficulty) = get_dtc_repair_data(base_code, lang);
    DtcCode {
        code,
        description: get_dtc_description(base_code, lang),
        status,
        source: source.to_string(),
        repair_tips: get_dtc_repair_tips(base_code, lang),
        causes,
        quick_check,
        difficulty,
        ecu_context: None,
    }
}

/// Response service of Mode 03/07/0A
pub fn dtc_response_service(status: &DtcStatus) -> u8 {
    match status {
        DtcStatus::Active => 0x43,
        DtcStatus::Pending => 0x47,
        DtcStatus::Permanent => 0x4A,
    }
}

/// Parse DTC response from Mode 03/07/0A
pub fn parse_dtc_response(
    response: &str,
    status: DtcStatus,
    source: &str,
    lang: &str,
) -> Vec<DtcCode> {
    let mut dtcs = Vec::new();
    for message in frames::assemble(response, &[dtc_response_service(&status)]) {
        for chunk in dtc_code_bytes(&message).as_chunks::<2>().0 {
            if *chunk == [0, 0] {
                continue;
            }
            let code = decode_dtc_bytes(chunk[0], chunk[1]);
            let mut dtc = build_dtc(code.clone(), &code, status.clone(), source, lang);
            dtc.ecu_context = message.header.clone();
            dtcs.push(dtc);
        }
    }
    dtcs
}

const UDS_TEST_FAILED: u8 = 0x01;
const UDS_PENDING: u8 = 0x04;
const UDS_CONFIRMED: u8 = 0x08;

/// Parse a UDS `59 <sub-function>` answer: status mask, then code and status.
///
/// An ECU also lists codes it only knows about: their status has none of the
/// three fault bits, so they are not faults and are left out.
pub fn parse_uds_dtc_response(
    response: &str,
    sub_function: u8,
    source: &str,
    lang: &str,
) -> Vec<DtcCode> {
    let mut dtcs = Vec::new();
    for message in frames::assemble(response, &[0x59, sub_function]) {
        for record in message.payload.get(3..).unwrap_or(&[]).as_chunks::<4>().0 {
            let [high, low, failure_type, flags] = *record;
            let status = if flags & (UDS_TEST_FAILED | UDS_CONFIRMED) != 0 {
                DtcStatus::Active
            } else if flags & UDS_PENDING != 0 {
                DtcStatus::Pending
            } else {
                continue;
            };
            if [high, low, failure_type] == [0, 0, 0] {
                continue;
            }
            let base_code = decode_dtc_bytes(high, low);
            let code = if failure_type == 0 {
                base_code.clone()
            } else {
                format!("{base_code}-{failure_type:02X}")
            };
            dtcs.push(build_dtc(code, &base_code, status, source, lang));
        }
    }
    dtcs
}

/// Get DTC description from embedded JSON database (bilingual: FR file + EN fallback)
pub fn get_dtc_description(code: &str, lang: &str) -> String {
    if lang == "fr" {
        if let Some(desc) = DTC_DESCRIPTIONS_FR.get(code) {
            return desc.clone();
        }
    }
    DTC_DESCRIPTIONS.get(code).cloned().unwrap_or_else(|| {
        if lang == "fr" {
            format!("Code {} — description non disponible", code)
        } else {
            format!("Code {} — description not available", code)
        }
    })
}

/// Get repair tips for DTC from embedded JSON database (language-aware)
pub fn get_dtc_repair_tips(code: &str, lang: &str) -> Option<String> {
    get_dtc_repair_tips_lang(code, lang)
}

/// Get repair tips in a specific language ("fr" or "en")
pub fn get_dtc_repair_tips_lang(code: &str, lang: &str) -> Option<String> {
    DTC_REPAIR_TIPS.get(code).map(|tips| {
        let mut result = String::new();
        let causes_label = if lang == "fr" {
            "Causes possibles:"
        } else {
            "Possible causes:"
        };
        let check_label = if lang == "fr" {
            "Vérification rapide: "
        } else {
            "Quick check: "
        };

        if let Some(causes) = &tips.causes {
            // Try requested language, fallback to other
            let lang_causes = causes
                .get(lang)
                .or_else(|| causes.get(if lang == "fr" { "en" } else { "fr" }));
            if let Some(causes_list) = lang_causes {
                if !causes_list.is_empty() {
                    result.push_str(causes_label);
                    result.push('\n');
                    for cause in causes_list {
                        result.push_str(&format!("- {}\n", cause));
                    }
                }
            }
        }

        if let Some(quick_check) = &tips.quick_check {
            let lang_check = quick_check
                .get(lang)
                .or_else(|| quick_check.get(if lang == "fr" { "en" } else { "fr" }));
            if let Some(check) = lang_check {
                if !check.is_empty() {
                    result.push_str(check_label);
                    result.push_str(check);
                    result.push('\n');
                }
            }
        }

        result.trim_end().to_string()
    })
}

/// Get structured repair data (causes, quick_check, difficulty)
pub fn get_dtc_repair_data(
    code: &str,
    lang: &str,
) -> (Option<Vec<String>>, Option<String>, Option<u32>) {
    if let Some(tips) = DTC_REPAIR_TIPS.get(code) {
        let lang_key = if lang == "fr" { "fr" } else { "en" };
        let causes = tips.causes.as_ref().and_then(|c| c.get(lang_key)).cloned();
        let quick_check = tips
            .quick_check
            .as_ref()
            .and_then(|q| q.get(lang_key))
            .cloned();
        let difficulty = tips.difficulty;
        (causes, quick_check, difficulty)
    } else {
        (None, None, None)
    }
}

#[cfg(test)]
#[path = "dtc_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "dtc_catalog_tests.rs"]
mod catalog_tests;
