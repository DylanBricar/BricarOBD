# BricarOBD

<p align="center">
  <img src="src-tauri/icons/icon.svg" alt="BricarOBD" width="128" height="128" />
</p>

<p align="center">
  <strong>Professional OBD-II diagnostic tool</strong><br/>
  Built with Rust (Tauri 2.x) + React + TypeScript
</p>

<p align="center">
  <img src="https://img.shields.io/github/v/release/DylanBricar/BricarOBD?style=flat-square&color=06B6D4" alt="Version" />
  <img src="https://img.shields.io/badge/rust-1.98.0-orange?style=flat-square" alt="Rust" />
  <img src="https://img.shields.io/badge/tauri-2.x-blue?style=flat-square" alt="Tauri" />
  <img src="https://img.shields.io/badge/platforms-macOS%20%7C%20Windows%20%7C%20Linux%20%7C%20Android-green?style=flat-square" alt="Platforms" />
  <img src="https://img.shields.io/badge/i18n-FR%20%7C%20EN-purple?style=flat-square" alt="Languages" />
</p>

---

## Features

### Database
- **3.17M operations** from DDT2000 database (PSA, VAG, BMW, Mercedes, Renault, Toyota, Honda, Hyundai/Kia, Fiat, Ford, Mazda, Subaru, Volvo)
- **8,645 DTC codes** with descriptions and repair tips
- **70 standard OBD-II PIDs** with real-time gauges and charts
- **391 manufacturer-specific DIDs** (PSA 204, Mercedes 30, Hyundai 29, Ford 20, etc.)
- **99 WMI codes** for VIN decoding
- **90 vehicle profiles** with ECU mappings

### Connection
- **9 OBD-II protocols** (CAN 500k/250k 11/29-bit, KWP2000 fast/slow, ISO 9141, J1850 PWM/VPW)
- **4 init strategies** for maximum ELM327 compatibility (genuine, STN, clones v1.5/v2.1)
- **Auto baud rate detection** (9600, 38400, 115200, 230400, 500000)
- **WiFi ELM327** support (TCP transport, auto-scan)
- **Chip detection** (Genuine ELM327, STN1110/2120, Clone identification)
- **Adaptive PID blacklisting** — auto-skips failing PIDs
- **Bus recovery** — auto-reconnect after 5 consecutive timeouts
- **TesterPresent keep-alive** for ECU sleep prevention

### Safety
- **SafetyGuard** with a default-deny policy: only listed read services are sent
- ECU write, actuator and regeneration operations remain disabled until an exact verified vehicle/ECU profile is available
- Always blocked: ECUReset (0x11), SecurityAccess (0x27), Download/Upload (0x34-0x37)
- Raw console restricted to explicitly allowlisted read-only diagnostic services; raw AT commands are blocked
- Path traversal protection on file exports

### Interface
- **Bilingual FR/EN** with full i18n
- **Glassmorphic automotive theme**, light and dark
- **8 pages**: Connection, Dashboard, Live Data, DTC, ECU Info, Monitors, History, Advanced
- **Developer console** with real-time TX/RX serial logs
- **CSV export** for live data recordings and DTC reports
- **Demo mode** (Peugeot 207) for testing without adapter

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19 + TypeScript 6 + Vite 8 + Tailwind CSS 4 |
| Backend | Rust + Tauri 2.x |
| Database | SQLite 503 MB (pre-built, 3.17M operations) |
| Serial | serialport crate (USB), TCP (WiFi) |
| Charts | Recharts |
| i18n | react-i18next (FR/EN) |

## Architecture

```
src/                          # React frontend
  pages/                      #   8 tab pages
  components/                 #   Reusable UI (Toast, DevConsole, Charts)
  hooks/                      #   Connection, recording, DTC actions, settings, updates
  stores/                     #   State (connection.ts, vehicle.ts)
  lib/                        #   Utils, i18n, devlog

src-tauri/src/                # Rust backend
  obd/                        #   OBD protocol layer
    connection/               #     ELM327 + OBDTransport trait
    frames.rs                 #     ISO-TP and multi-ECU answers
    transport.rs              #     Serial/WiFi/BLE transports
    safety.rs                 #     SafetyGuard (default-deny)
    pid.rs                    #     70 PID definitions + decoders
    dtc.rs                    #     DTC parsing (OBD + UDS)
    vin.rs                    #     VIN decoding (99 WMI codes)
    ecu_profiles.rs           #     391 DIDs + ECU maps
    anomaly.rs                #     Real-time anomaly detection
    demo.rs                   #     Demo data generator
  commands/                   #   Tauri IPC handlers
    connection.rs             #     Connect/disconnect/WiFi
    dashboard.rs              #     PID polling + blacklist
    dtc.rs                    #     Multi-method DTC scan
    ecu.rs                    #     ECU discovery + raw commands
    database.rs               #     SQLite queries
    settings.rs               #     CSV export + dev logs
  db/                         #   SQLite database layer
  models/                     #   Shared data types
```

## Getting Started

### Prerequisites

- **Node.js** 24.15+
- **Rust** 1.98.0
- **pnpm** 11.25+

### macOS additional

```bash
# Xcode command line tools
xcode-select --install
```

### Android additional

```bash
# Android SDK + NDK
# Set ANDROID_HOME, JAVA_HOME
# Install targets:
rustup target add aarch64-linux-android armv7-linux-androideabi x86_64-linux-android i686-linux-android
```

### Development

```bash
# Install dependencies
pnpm install

# Run in dev mode (desktop)
pnpm tauri dev

# Run in dev mode (Android)
pnpm tauri android dev
```

### Build

```bash
# macOS (.app + .dmg)
pnpm tauri build

# Android (.apk)
pnpm tauri android build

# Windows (.msi + .exe)
pnpm tauri build

# Linux (.deb + .AppImage)
pnpm tauri build
```

## Release Builds

### macOS

The macOS build produces a `.app` bundle and `.dmg` installer:

```bash
pnpm tauri build
# Output: src-tauri/target/release/bundle/macos/BricarOBD.app
# Output: src-tauri/target/release/bundle/dmg/BricarOBD_<version>_aarch64.dmg
```

### Android

```bash
# Initialize Android project (first time only)
pnpm tauri android init

# Debug APK
pnpm tauri android build --debug

# Release APK (requires signing)
pnpm tauri android build
# Output: src-tauri/gen/android/app/build/outputs/apk/
```

> **Note**: The release workflow currently downloads the same 503 MB SQLite
> database before desktop and Android builds. Moving the mobile catalog to a
> compressed first-launch download remains a future size optimization.

GitHub releases publish the signed desktop installers automatically. The Android
release job is enabled only when a stable signing key is configured with the
`ANDROID_SIGNING_ENABLED` repository variable and the `ANDROID_KEY_BASE64`,
`ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` secrets. Unsigned APKs are never
published.

## Screenshots

| Dashboard | Live Data | DTC Codes |
|-----------|-----------|-----------|
| Real-time gauges | PID table + charts | Scan + search + repair tips |

| ECU Info | Advanced | Connection |
|----------|----------|------------|
| Multi-ECU discovery | Raw UDS commands | USB + WiFi + Demo |

## Security

BricarOBD implements a multi-layered safety system:

1. **SafetyGuard** — default-deny policy blocks all write services in normal mode
2. **Advanced mode** — write services (2E, 2F, 30, 31), actuator tests and regenerations stay disabled until an exact verified vehicle/ECU profile is available
3. **Always blocked** — ECUReset, SecurityAccess, Download/Upload, WriteMemory, CommControl
4. **AT command filter** — dangerous AT commands (ATMA, ATBD, ATBI, ATPP, ATWS) always blocked
5. **Path validation** — file exports confined to `BricarOBD_Exports/` directory
6. **WiFi validation** — only private/link-local IPs accepted for adapter connections

## License

See [LICENSE](LICENSE).
