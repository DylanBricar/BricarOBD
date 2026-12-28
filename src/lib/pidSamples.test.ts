import { describe, expect, it } from "vitest";
import type { PidValue } from "@/stores/vehicleTypes";
import { mergePidValues, observedRange, samplesWithin } from "./pidSamples";

const pid = (value: number, timestamp: number, id = 0x0c): PidValue => ({
  pid: id, name: "RPM", value, unit: "RPM", min: 0, max: 16383, history: [], timestamp,
});

describe("mergePidValues()", () => {
  it("keeps the measured samples with their time", () => {
    const first = mergePidValues(new Map(), [pid(800, 1000)], 1000);
    const second = mergePidValues(first, [pid(900, 4000)], 4000);
    expect(second.get(0x0c)?.samples).toEqual([{ time: 1000, value: 800 }, { time: 4000, value: 900 }]);
    expect(first.get(0x0c)?.samples).toHaveLength(1);
  });

  it("drops a value that is no longer updated, even when nothing answers", () => {
    const known = mergePidValues(new Map(), [pid(800, 1000)], 1000);
    expect(mergePidValues(known, [], 20_000)).toBe(known);
    expect(mergePidValues(known, [], 40_000).size).toBe(0);
  });
});

describe("samples", () => {
  const samples = [{ time: 0, value: 10 }, { time: 40_000, value: 30 }, { time: 60_000, value: 20 }];

  it("selects a duration, not a number of samples", () => {
    expect(samplesWithin(samples, 30_000)).toEqual(samples.slice(1));
    expect(samplesWithin([], 30_000)).toEqual([]);
  });

  it("reports measured extremes", () => {
    expect(observedRange(samples, 0)).toEqual({ min: 10, max: 30, average: 20 });
    expect(observedRange([], 5)).toEqual({ min: 5, max: 5, average: 5 });
  });
});
