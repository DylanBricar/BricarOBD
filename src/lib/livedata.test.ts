import { describe, expect, it } from "vitest";
import type { PidValue } from "@/stores/vehicle";
import { csvHeader, pidDisplay, pidRow } from "./livedata";

const pid = (values: Partial<PidValue>): PidValue => ({
  pid: 0x0c, name: "RPM", value: 1500.5, unit: "RPM", min: 0, max: 16383.75, history: [], timestamp: 1000, ...values,
});

describe("pidRow()", () => {
  it("has one cell per column, with the time of the measure", () => {
    const row = pidRow(pid({}));
    expect(row).toEqual(["1970-01-01T00:00:01.000Z", "0x0C", "RPM", 1500.5, "RPM", 0, 16383.75]);
    expect(row).toHaveLength(csvHeader((key) => key).length);
  });

  it("keeps the precision needed to read a lambda value", () => {
    expect(pidRow(pid({ value: 0.98765, unit: "λ" }))[3]).toBe(0.988);
  });
});

describe("pidDisplay()", () => {
  it("scales the rev counter to 8000 RPM", () => {
    expect(pidDisplay(pid({}))).toMatchObject({ labelKey: "dashboard.rpm", scaleMin: 0, scaleMax: 8000 });
  });

  it("uses the sensor limits of any other parameter", () => {
    expect(pidDisplay(pid({ pid: 0x0a, unit: "kPa", min: 0, max: 765 }))).toMatchObject({ scaleMax: 765 });
  });

  it("never returns an empty scale", () => {
    const { scaleMin, scaleMax } = pidDisplay(pid({ pid: 0x99, min: 0, max: 0 }));
    expect(scaleMax).toBeGreaterThan(scaleMin);
  });
});
