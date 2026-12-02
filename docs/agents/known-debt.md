# Known debt

## Authored files above 400 lines

| Lines | File |
| --- | --- |
| 1444 | `src-tauri/src/obd/pid.rs` (PID definitions table) |
| 764 | `src-tauri/src/obd/demo.rs` |
| 605 | `src-tauri/src/db/database.rs` |
| 581 | `src/hooks/useAutoUpdate.test.ts` |
| 578 | `src-tauri/src/commands/dashboard.rs` |
| 550 | `src-tauri/src/commands/diagnostic.rs` |
| 518 | `src-tauri/src/commands/vin_parser.rs` |
| 500 | `src/stores/connection.test.ts` |
| 488 | `src-tauri/src/obd/connection/mod.rs` |
| 466 | `src-tauri/src/commands/ecu.rs` |
| 452 | `src/lib/livedata.test.ts` |
| 444 | `src-tauri/src/commands/dtc_clear.rs` |
| 442 | `src-tauri/src/commands/mode06_names.rs` |
| 433 | `src-tauri/src/commands/ecu_scan.rs` |
| 428 | `src-tauri/src/models/mod.rs` |
| 428 | `src-tauri/src/obd/safety.rs` (includes its tests) |

## Gaps and open points

- Pages and most components have no colocated frontend tests; coverage is
  concentrated in `lib/`, `stores/` and `hooks/`.
- Physical validation per [HARDWARE_VALIDATION.md](../HARDWARE_VALIDATION.md) is
  still required before claiming adapter or vehicle compatibility.
- Upstream informational advisories remain visible in `cargo audit`
  (`proc-macro-error` unmaintained, GLib unsoundness through GTK).
- Release builds download the full 503 MB database for desktop and Android;
  moving the mobile catalog to a compressed first-launch download is pending.
