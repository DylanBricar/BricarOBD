/** Stored instead of a count when the codes were never read: 0 would mean "no code". */
export const DTC_NOT_READ = -1;

export interface StoredSession {
  id: number;
  timestamp: string;
  make: string;
  model: string;
  dtc_count: number;
  notes: string;
}

export interface Session {
  id: number;
  date: Date;
  vehicle: string;
  /** null: the codes were never read during this session. */
  dtcCount: number | null;
  notes: string;
  dtcCodes: string[];
}

/** SAE J2012 codes are hexadecimal, and UDS adds a failure type: P0420, P2A00, U0100-87. */
const DTC_CODE = /\b[PCBU][0-3][0-9A-F]{3}(?:-[0-9A-F]{2})?\b/gi;

export function toSession(stored: StoredSession): Session {
  return {
    id: stored.id,
    // SQLite stores UTC without saying so.
    date: new Date(`${stored.timestamp.replace(" ", "T")}Z`),
    vehicle: `${stored.make} ${stored.model}`.trim(),
    dtcCount: stored.dtc_count === DTC_NOT_READ ? null : stored.dtc_count,
    notes: stored.notes,
    dtcCodes: Array.from(new Set(stored.notes.match(DTC_CODE)?.map((code) => code.toUpperCase()))),
  };
}

export function matchesSession(session: Session, query: string): boolean {
  const text = `${session.vehicle} ${session.notes}`.toLowerCase();
  return text.includes(query.toLowerCase());
}
