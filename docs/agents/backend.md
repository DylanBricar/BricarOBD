# Rust backend rules

Applies to `src-tauri/**/*.rs`. Safety rules are in [obd-safety.md](obd-safety.md).

## Connection access

- Always check `is_demo()` before touching the real serial connection and use
  `with_real_connection()` to reach the ELM327 connection; never access the
  static directly.
- Reuse the static `Mutex` `DemoConnection` singleton; never create one per call.

## Errors and locks

- Mutex locks use `unwrap_or_else(|e| e.into_inner())`; never bare `unwrap()` or
  `expect()` in commands.
- Propagate errors with `?` and `map_err()`; log to `dev_log::log_error()` before
  returning `Err`.
- Do not use `?` inside the protocol cycling loop (it aborts on the first
  error). A serial error while scanning PIDs skips that PID instead of aborting.
- Never hold a Mutex across `.await`; run blocking serial I/O in
  `tokio::task::spawn_blocking()`.

## Logging

- All OBD commands go through `send_command()`, which logs TX/RX to `dev_log`.
- Every function in `commands/` logs to `dev_log` for the Dev Console:
  `log_tx`/`log_rx`, `log_info` for success, `log_warn` for fallbacks,
  `log_error` for failures.

## Serial and ELM327

- 8N1 framing; 5 s default timeout, 10-12 s for KWP 5-baud init.
- Flush the buffer before each init strategy; 30 ms inter-command delay.
- Read in 256-byte chunks, never byte by byte.
- Filter response noise: SEARCHING, BUS INIT, NO DATA, CAN ERROR, BUFFER FULL,
  BUS BUSY. An echo, a truncated ISO-TP message or an unexpected service is an
  error, not data (`obd/frames.rs`). Reset CAN headers (`ATSH7DF`,
  or `ATSHDB33F1` on 29-bit CAN) after ECU-specific commands. Outside CAN never set a
  header: the adapter builds it, and a CAN address there silences the vehicle.
- A clone can refuse `ATDPN`: `protocol_identity.rs` then derives the protocol from the
  headers, or tries each one. Never guess CAN: an unknown protocol gets no header.
- "No code" needs a complete Mode 03 answer. On protocols 1 to 5 only, `NO DATA` counts
  when `0100` answers right after. An empty UDS answer from another ECU proves nothing.

## Data and performance

- PID ids are `u16` (standard 0x00-0xFF and manufacturer DIDs 0x0100-0xFFFF).
- Structs sent to the frontend use `#[serde(rename_all = "camelCase")]`;
  optional fields `skip_serializing_if = "Option::is_none"`; DTC status enum
  serializes lowercase.
- SQLite PRAGMAs: `journal_mode=WAL`, `synchronous=NORMAL`, `cache_size=-32000`.
  Database queries always take a LIMIT.
- PID history capped at 120 entries per PID (prefer `VecDeque`); dev log capped
  at 5000 entries.

## File size

Split modules approaching 400 lines into sibling modules with `pub use`
re-exports. Rust test modules for a single module may exceed 400 lines.
