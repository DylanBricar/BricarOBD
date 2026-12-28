import { beforeEach, describe, expect, it } from "vitest";
import type { DtcCode } from "./vehicleTypes";
import { loadDtcHistory, recordDtcs } from "./dtcHistory";

const code = (value: string): DtcCode => ({ code: value, description: "", status: "active", source: "OBD Mode 03" });

describe("DTC history", () => {
  beforeEach(() => localStorage.clear());

  it("never shows the codes of another vehicle", () => {
    recordDtcs([code("P0420")], "VIN-A", 1);
    recordDtcs([code("P0300")], "VIN-B", 2);
    expect(loadDtcHistory("VIN-A").map((entry) => entry.code)).toEqual(["P0420"]);
    expect(loadDtcHistory("")).toEqual([]);
  });

  it("keeps the first date of a code and entries saved by earlier versions", () => {
    localStorage.setItem("bricarobd_dtc_history", JSON.stringify([{ ...code("P0171"), seenAt: 0 }]));
    recordDtcs([code("P0420")], "VIN-A", 1);
    recordDtcs([code("P0420")], "VIN-A", 9);
    expect(loadDtcHistory("VIN-A").filter((entry) => entry.vin).map((entry) => entry.seenAt)).toEqual([1]);
    expect(JSON.parse(localStorage.getItem("bricarobd_dtc_history") ?? "[]")).toHaveLength(2);
  });

  it("returns the codes of earlier versions without giving them to the current vehicle", () => {
    localStorage.setItem("bricarobd_dtc_history", JSON.stringify([{ ...code("P0171"), seenAt: 0 }]));
    const recorded = recordDtcs([code("P0171")], "VIN-A", 1);
    expect(recorded.map((entry) => entry.vin)).toEqual([undefined, "VIN-A"]);
    for (const vin of ["VIN-B", ""]) {
      expect(loadDtcHistory(vin).map((entry) => [entry.code, entry.vin])).toEqual([["P0171", undefined]]);
    }
  });

  it("survives damaged storage", () => {
    localStorage.setItem("bricarobd_dtc_history", "{broken");
    expect(loadDtcHistory("VIN-A")).toEqual([]);
  });
});
