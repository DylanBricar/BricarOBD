# Release and operations

- `auto-release.yml` publishes a release after a push to `main`, except for
  changes limited to root Markdown files and workflow files. `build-release.yml`
  builds the signed installers. Both run `scripts/verify-updater-artifacts.mjs`
  before a release becomes public (formats, version, signatures, HTTPS, URLs
  belonging to the release assets).
- Updater: Tauri 2 plugin with the `latest.json` endpoint. Supported artifacts:
  MSI/NSIS on Windows, AppImage/DEB on Linux, `.app.tar.gz` on macOS. The legacy
  Tauri v1 `zip` feature is disabled (default features off, `rustls-tls` and
  `system-proxy` kept); any packaging change must stay compatible with the
  verified formats.
- Android releases are published only when `ANDROID_SIGNING_ENABLED` is set with
  the `ANDROID_KEY_BASE64`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`
  secrets. Unsigned APKs are never published.
- The 503 MB `src-tauri/data/bricarobd.db` comes from the GitHub release assets
  (`scripts/check-db.sh`); CI downloads and verifies it.
- Do not run operations on a real vehicle, install a release or restart anything
  without explicit authorization.
