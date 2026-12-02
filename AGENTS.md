# BricarOBD

Local OBD-II diagnostic app (desktop and Android) with FR/EN UI, demo mode and
ELM327 over USB serial, Wi-Fi or BLE. Tauri 2 desktop shell: React 19 +
TypeScript 6 + Vite 8 + Tailwind CSS 4 frontend (not Next.js), Rust backend with
rusqlite and serialport. The 503 MB SQLite catalog is downloaded separately,
never committed.

## Commands

| Task | Command |
| --- | --- |
| Install | `pnpm install --frozen-lockfile` |
| Check database present | `bash scripts/check-db.sh` |
| Dev (desktop) | `pnpm tauri dev` |
| Frontend lint | `pnpm lint` |
| Frontend tests | `pnpm test` |
| Release-script tests | `pnpm test:release-scripts` |
| Frontend build (types + Vite) | `pnpm build` |
| Rust format | `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check` |
| Rust lint | `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --all-features --locked -- -D warnings` |
| Rust tests | `cargo test --manifest-path src-tauri/Cargo.toml --all-features --locked` |
| Dependency audit | `pnpm audit` and `cargo audit` (CI) |

## Critical rules

- Every OBD command outside the Advanced page is read-only (Mode 01, 03, 07, 09,
  0A, Service 22, 3E). Write services, actuator tests and regenerations stay
  backend-disabled until an exact verified vehicle/ECU profile exists. See
  [OBD safety](docs/agents/obd-safety.md) for the always-blocked list.
- Never mix demo and real modes; never return demo data in real mode.
- Never trust frontend file paths: sanitize names and keep exports inside
  `BricarOBD_Exports/`.
- Never use a real vehicle to validate a cleanup or refactor. Physical claims
  need [hardware validation](docs/HARDWARE_VALIDATION.md).
- All user-visible strings go through `t()` in both FR and EN.
- A push to `main` outside Markdown/workflow files triggers `auto-release.yml`
  (public signed release). Check the change before pushing.

## Where to look

| Topic | File | Read when |
| --- | --- | --- |
| Shared baseline | [docs/agents/engineering-standards.md](docs/agents/engineering-standards.md) | Every code change |
| Architecture | [docs/agents/architecture.md](docs/agents/architecture.md) | Navigating `src/` or `src-tauri/` |
| OBD safety | [docs/agents/obd-safety.md](docs/agents/obd-safety.md) | Any OBD command, console or connection change |
| Rust backend | [docs/agents/backend.md](docs/agents/backend.md) | Editing `src-tauri/**/*.rs` |
| React frontend | [docs/agents/frontend.md](docs/agents/frontend.md) | Editing `src/**/*.ts(x)` |
| Testing | [docs/agents/testing.md](docs/agents/testing.md) | Choosing and running checks |
| Hardware validation | [docs/HARDWARE_VALIDATION.md](docs/HARDWARE_VALIDATION.md) | Claiming adapter or vehicle compatibility |
| Release | [docs/agents/operations.md](docs/agents/operations.md) | Release workflows, updater, Android signing |
| Known debt | [docs/agents/known-debt.md](docs/agents/known-debt.md) | Touching large files or untested areas |
| Human setup | [README.md](README.md) | Prerequisites and builds |
