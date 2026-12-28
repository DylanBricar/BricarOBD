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

/** Up to v2.0.32 entries had no VIN: nobody knows which vehicle, or demo, they come from. */
export const isUnknownVehicle = (entry: DtcHistoryEntry): boolean => !entry.vin;

const isVisibleFor = (vin: string) => (entry: DtcHistoryEntry) => isUnknownVehicle(entry) || entry.vin === vin;

/** Codes seen on this vehicle, and those of an unknown vehicle, never those of another one. */
export function loadDtcHistory(vin: string): DtcHistoryEntry[] {
  return loadAll().filter(isVisibleFor(vin));
}

/** Remember the codes of a real vehicle and return its history. */
export function recordDtcs(codes: DtcCode[], vin: string, now: number): DtcHistoryEntry[] {
  if (!vin) return loadDtcHistory(vin);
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
  return [...all, ...added].filter(isVisibleFor(vin));
}
