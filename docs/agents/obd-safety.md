# OBD safety contract

Enforced in `src-tauri/src/obd/safety.rs` (`SafetyGuard`, default-deny).

- All OBD commands outside the Advanced page are read-only: Mode 01, 03, 07, 09,
  0A, Service 22, 3E.
- Write services (2E, 2F, 30, 31), actuator tests and regeneration operations
  stay backend-disabled until an exact verified vehicle/ECU profile is available.
- Always blocked everywhere: 0x11 ECUReset, 0x27 SecurityAccess, 0x34-0x37
  Download/Upload/Transfer, 0x3D WriteMemory, 0x28 CommunicationControl.
- Never send write commands outside `send_raw_command`. Use
  `SafetyGuard::check_command()` for normal commands and
  `check_command_advanced()` only for the Advanced page.
- Mode 04 (Clear DTCs) requires the SafetyGuard check plus a frontend
  confirmation dialog. It reports `UNVERIFIED` when the codes cannot be read back. On a real vehicle, clear DTCs only on a bench vehicle with
  explicit authorization.
- Raw console: default-deny; allow only explicitly listed read-only diagnostic
  services; block raw AT commands and anything that is not hexadecimal. Dangerous AT commands (ATMA, ATBD, ATBI, ATPP,
  ATWS) are always blocked.
- Wi-Fi adapters: accept only private or link-local IP addresses.
- File I/O: never trust frontend paths; sanitize filenames and validate that the
  resolved path stays inside `BricarOBD_Exports/`.
- Never log security keys (VIN is acceptable).
