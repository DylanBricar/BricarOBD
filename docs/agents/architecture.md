# Architecture

```text
src/                    React frontend
  pages/                One file per tab (Connection, Dashboard, LiveData, DTC,
                        ECUInfo, Monitors, History, Advanced, FreezeFrame, Mode06)
  components/           Reusable UI (Toast, DevConsole, charts, gauges)
  hooks/                useToast, useAutoUpdate, useConnectionEffects, useAndroidBridge
  stores/               State (connection.ts, vehicle.ts, theme.ts)
  lib/                  Utils, CSV, live data, units, devlog, i18n/ (one file per area)
  styles/               Tailwind globals

src-tauri/src/          Rust backend
  obd/                  Protocol layer: connection/, transport (serial, Wi-Fi, BLE),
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
  `with_real_connection()`. If a real read fails, return an empty `Vec`, never
  demo data.
- Connection resilience: four init strategies, protocol cycling with
  per-protocol timeouts, retries on PID reads.

## UI direction

Dark automotive dashboard with glass surfaces (`glass-card`), gauges and
real-time charts, explicit notifications, a bounded developer console and
react-i18next translations.
