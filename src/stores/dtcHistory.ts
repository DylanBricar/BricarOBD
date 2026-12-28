import type { DtcCode, DtcHistoryEntry } from "./vehicleTypes";

const STORAGE_KEY = "bricarobd_dtc_history";
const MAX_ENTRIES = 500;

function loadAll(): DtcHistoryEntry[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((entry) => typeof entry?.code === "string") : [];
  } catch {
    return [];
  }
}

/** Codes seen on this vehicle. Entries saved without a VIN belong to an unknown vehicle. */
export function loadDtcHistory(vin: string): DtcHistoryEntry[] {
  return vin ? loadAll().filter((entry) => entry.vin === vin) : [];
}

/** Remember the codes of a real vehicle and return its history. */
export function recordDtcs(codes: DtcCode[], vin: string, now: number): DtcHistoryEntry[] {
  if (!vin) return [];
  const all = loadAll();
  const known = new Set(all.filter((entry) => entry.vin === vin).map((entry) => entry.code));
  const added = codes
    .filter((code) => !known.has(code.code))
    .map(({ repairTips: _repairTips, ...code }) => ({ ...code, vin, seenAt: now }));
  if (added.length > 0) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...all, ...added].slice(-MAX_ENTRIES)));
    } catch {
      // Storage full or disabled: the codes are still shown for this session.
    }
  }
  return [...all, ...added].filter((entry) => entry.vin === vin);
}
