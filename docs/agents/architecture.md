# Architecture

```text
src/                    React frontend
  pages/                One file per tab (Connection, Dashboard, LiveData, DTC,
                        ECUInfo, Monitors, History, Advanced, FreezeFrame, Mode06)
  components/           Reusable UI (Toast, DevConsole, charts, gauges)
  hooks/                Connection effects, DTC actions, live recording, saved
                        sessions, settings, CSV export, updates, Android bridges
  stores/               State: connection, vehicle (live values, DTC), diagnosticReads
                        (monitors, Mode 06, freeze frame), dtcHistory, theme
  lib/                  Utils, CSV, live data, units, devlog, i18n/ (one file per area)
  styles/               Tailwind globals

src-tauri/src/          Rust backend
  obd/                  Protocol layer: connection/, frames (ISO-TP, multi-ECU), transport (serial, Wi-Fi, BLE),
                        pid, dtc, vin, safety, nrc, anomaly, demo, dev_log
  commands/             Tauri command handlers (connection, dashboard, dtc, ecu,
                        database, diagnostic, settings, ...)
  db/                   SQLite database layer
  models/               Shared data types
src-tauri/data/         JSON catalogs (committed) and bricarobd.db (downloaded, ignored)
src-tauri/tests/        OBD regression replay and updater security tests
scripts/                Release helpers (updater artifact check, Android signing/bridge)
```

- IPC: the frontend calls the backend with `invoke()` from
  `@tauri-apps/api/core`; handlers live in `src-tauri/src/commands/`.
- Database: pre-built SQLite (about 3.17M operations, 90 vehicle profiles,
  4866 ECUs), opened once at startup in `setup()` and never reopened.

## Connection modes

- `ConnectionMode::Demo`: all data comes from `DemoConnection` (JS and Rust demo
  generators).
- `ConnectionMode::Real`: all data comes from the real ELM327.
- Never mix modes: if `is_demo()` use `DemoConnection`, otherwise
  `with_real_connection()`. A failed real read returns an error, never demo data
  and never an empty list: an empty list means that the vehicle answered
  "nothing". Demo mode is refused while an adapter is connected or connecting.
- Connection resilience: four init strategies, protocol cycling with
  per-protocol timeouts, retries on PID reads.

## Windows and capabilities

`src-tauri/capabilities/default.json` covers the main window (updates, restart,
and the opener limited to Google and YouTube searches); `dev-console.json` gives
the log window the core permissions only. Do not add a permission to both.

## UI direction

Automotive dashboard, light and dark, with glass surfaces (`glass-card`), gauges and
real-time charts, explicit notifications, a bounded developer console and
react-i18next translations.
