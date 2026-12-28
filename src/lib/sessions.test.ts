import { describe, expect, it } from "vitest";
import { toSession } from "./sessions";

const stored = { id: 1, timestamp: "2026-01-02 23:30:00", make: "Peugeot", model: "", dtc_count: 3, notes: "" };

describe("toSession()", () => {
  it("finds hexadecimal codes and failure types", () => {
    expect(toSession({ ...stored, notes: "P0420, P2A0F, U0100-87" }).dtcCodes).toEqual(["P0420", "P2A0F", "U0100-87"]);
  });

  it("reads the stored date as UTC", () => {
    expect(toSession(stored).date.toISOString()).toBe("2026-01-02T23:30:00.000Z");
  });

  it("tells unread codes from no code", () => {
    expect(toSession({ ...stored, dtc_count: -1 }).dtcCount).toBeNull();
    expect(toSession({ ...stored, dtc_count: 0 }).dtcCount).toBe(0);
  });
});
