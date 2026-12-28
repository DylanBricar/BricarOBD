# React frontend rules

Applies to `src/**/*.{ts,tsx}`.

## i18n

- Every user-visible string uses `t("key")` from `useTranslation()`; never
  hardcode French or English. Add each key to both FR and EN in `src/lib/i18n/`.
- Dates use `i18n.language` for the locale, never a hardcoded `"fr-FR"`.
- Module-level constants containing `t()` do not re-render on language switch:
  define them inside the component.

## State and lifecycle

- Connection state: custom store in `stores/connection.ts`, subscribed through
  `useEffect` (not `useState`) to avoid leaks. Vehicle data: `useVehicleData()`
  in `stores/vehicle.ts`.
- The backend outlives the page: `endPreviousSession` disconnects it once per page load,
  and every connection waits for it.
- DTC history entries without a VIN (up to v2.0.32) stay under "unknown vehicle".
- Polling has one source at a time: `manufacturerRef` is null in demo mode, and
  `changeRefreshRate` keeps the current source.
- Every `useEffect` cleans up intervals, listeners, subscriptions, timers,
  `FileReader` and object URLs. Keep interval ids in refs. Restore any
  `console.log` override on cleanup.
- `stopPolling()` clears `pidData`; reset `selectedPids` when `pidData` goes from
  0 to N (reconnect), detected with a ref.
- Cap buffers: PID history 120, logs 5000; DTC history is saved to
  `localStorage` per VIN, never in demo mode. Keep large buffers in refs, not state.
- Cancel pending `invoke()` calls on unmount when possible. Do not create
  objects or arrays inline in JSX; render only visible items of large lists.
- Use `useMemo` for expensive derived lists and `useCallback` for handlers passed
  as props or polling functions. Render `{data && <Component />}` instead of
  placeholder zero values. Use stable `key` props.

## Tauri constraints

- Always call the real backend with `invoke()`; never fake backend calls.
- Blob URL downloads do not work in the Tauri webview: use
  `invoke("save_csv_file")`.
- `window.open()` does not work: use `openUrl()` from the opener plugin. Its
  allowed addresses are in `src-tauri/capabilities/default.json`.
- The database is initialized at Rust startup; commands can be called at once.

## Diagnostic truth

- Every vehicle read has a `ReadState` (`unread`, `done`, `failed`). Show "no
  fault" or "no result" only when it is `done`; use `ReadNotice` for a failure.
- `clear_dtcs` returns `OK`, `PARTIAL` or `UNVERIFIED`; say which, then read again.
- Do not clamp or round a measured value into another one: `CircularGauge` limits
  the arc only, `formatMeasure()` chooses the decimals.
- An answer that arrives after a disconnection or a vehicle change is dropped.

## UI patterns

- Toast: `{ message; type: "success" | "error" }`, green/red, X button,
  auto-dismiss after 5 s with the timer cleared on cleanup.
- Dev Console: prefix logs with `[BricarOBD]`; backend logs are polled with
  `invoke("get_dev_logs", { sinceIndex })` every 500 ms; it returns `nextIndex`.
- Polling interval configurable 500 ms-5 s; Recharts real-time charts use
  `isAnimationActive={false}`; debounce searches over large datasets.
- Tailwind utilities; custom classes only in `globals.css` `@layer components`;
  theme colors use the `obd-*` prefix and are CSS variables for each theme (never
  `text-white` or a hexadecimal color). Dialogs use `components/Dialog.tsx`. Primary target 1280x800 desktop,
  mobile-first responsive. Nav items use `w-full border border-transparent`.
- Naming: pages and components PascalCase, stores and utils camelCase.
- Split components approaching 400 lines into `components/` with clear props.
