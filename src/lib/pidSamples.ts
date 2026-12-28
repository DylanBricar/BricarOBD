import type { PidSample, PidValue } from "@/stores/vehicleTypes";

const MAX_SAMPLES = 1200;
export const STALE_AFTER_MS = 30_000;

/** Add a poll to the known values, and drop those the vehicle no longer updates. */
export function mergePidValues(
  previous: Map<number, PidValue>,
  incoming: PidValue[],
  now: number,
): Map<number, PidValue> {
  const merged = new Map(previous);
  for (const pid of incoming) {
    const samples = previous.get(pid.pid)?.samples ?? [];
    merged.set(pid.pid, {
      ...pid,
      samples: [...samples, { time: pid.timestamp, value: pid.value }].slice(-MAX_SAMPLES),
    });
  }
  for (const [id, pid] of merged) {
    if (pid.timestamp < now - STALE_AFTER_MS) merged.delete(id);
  }
  return incoming.length === 0 && merged.size === previous.size ? previous : merged;
}

/** Samples of the last `durationMs`, counted back from the newest one. */
export function samplesWithin(samples: PidSample[], durationMs: number): PidSample[] {
  const newest = samples[samples.length - 1];
  return newest ? samples.filter((sample) => sample.time >= newest.time - durationMs) : [];
}

/** Lowest, highest and mean values really measured, not the limits of the sensor. */
export function observedRange(samples: PidSample[], fallback: number) {
  if (samples.length === 0) return { min: fallback, max: fallback, average: fallback };
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  for (const { value } of samples) {
    min = Math.min(min, value);
    max = Math.max(max, value);
    sum += value;
  }
  return { min, max, average: sum / samples.length };
}
