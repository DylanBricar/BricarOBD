# Testing

- Frontend: Vitest + Testing Library + jsdom (`vitest.config.ts`, `src/test/`,
  mocks in `src/__mocks__/`), tests colocated as `*.test.ts(x)`.
- Release scripts: `node --test scripts/*.test.mjs` (`pnpm test:release-scripts`).
- Rust: unit tests in modules; `src-tauri/tests/obd_regressions.rs` replays a
  deterministic ELM327 corpus (framing, noise, multi-ECU, VIN, DTC, Mode 06,
  freeze frames, injector DIDs) without a vehicle;
  `src-tauri/tests/updater_security.rs` checks updater signature handling in the
  Tauri MockRuntime. `build.rs` adds a Common Controls v6 manifest to Windows
  test targets only.
- CI (`.github/workflows/quality.yml`) runs lint, frontend and release-script
  tests, build, `pnpm audit`, `cargo fmt`, strict Clippy, `cargo test` and
  `cargo audit`. Do not disable or ignore tests, and do not hide audit warnings.
- A replay or demo test never proves physical compatibility. Keep replay,
  bench-adapter and real-vehicle results as separate evidence levels
  ([hardware validation](../HARDWARE_VALIDATION.md)).
