# Known debt

## Authored files above 400 lines

| Lines | File |
| --- | --- |
| 1454 | `src-tauri/src/obd/pid.rs` (PID definitions table) |
| 790 | `src-tauri/src/obd/demo.rs` |
| 592 | `src/hooks/useAutoUpdate.test.ts` |
| 553 | `src-tauri/src/commands/dashboard.rs` |
| 548 | `src-tauri/src/commands/vin_parser.rs` |
| 532 | `src/stores/connection.test.ts` |
| 533 | `src-tauri/src/obd/connection/mod.rs` |
| 457 | `src-tauri/src/obd/safety.rs` (includes its tests) |
| 429 | `src-tauri/src/models/mod.rs` |
| 425 | `src-tauri/src/commands/ecu_scan.rs` |
| 414 | `src-tauri/src/commands/ecu.rs` |

## Gaps and open points

- Most pages have no colocated frontend tests; coverage is concentrated in
  `lib/`, `stores/` and `hooks/`.
- The frontend expects `window.AndroidBle` and `window.AndroidWifi`, which no
  script in this repository adds to the generated Android project. BLE and Wi-Fi
  scan on Android stay unverified.
- `cfg(mobile)` code is compiled only by the Android release job, not by
  `quality.yml`. Android safe areas (edge to edge) are unverified on a device.
- English always shows imperial units; there is no separate units setting.
- Temperature and voltage alerts appear on the Dashboard page only.
- DTC texts: P0001-P0799 follow the SAE J2012 definitions in both languages. The
  other ranges come from a word-for-word translation of extracted data: about a
  third of the French texts are still in English, and generic B0/C0 texts have
  no source. Manufacturer codes carry a warning because their meaning depends on
  the make.
- `PID_FAIL_COUNT` in `dashboard.rs` is filled and reset but no longer decides
  anything: silent parameters stay in the rotation.
- `check_anomalies` and `get_vehicle_info_extended` are registered but no page
  calls them.
- Physical validation per [HARDWARE_VALIDATION.md](../HARDWARE_VALIDATION.md) is
  still required before claiming adapter or vehicle compatibility.
- Upstream informational advisories remain visible in `cargo audit`
  (`proc-macro-error`, `chrono`, `zvariant` and `zbus_names` unmaintained, GLib
  unsoundness through GTK).
- Release builds download the full 503 MB database for desktop and Android;
  moving the mobile catalog to a compressed first-launch download is pending.
