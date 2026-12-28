import type { PidValue } from "@/stores/vehicle";
import type { CsvRow } from "@/lib/csv";

export function csvHeader(t: (key: string) => string): CsvRow {
  return ["Timestamp", "Pid", "Name", "Value", "Unit", "Min", "Max"].map((column) => t(`liveData.csv${column}`));
}

/** One measure, in the unit read from the vehicle, at the time it was read. */
export function pidRow(pid: PidValue): CsvRow {
  return [
    new Date(pid.timestamp).toISOString(),
    `0x${pid.pid.toString(16).toUpperCase().padStart(2, "0")}`,
    pid.name,
    Number(pid.value.toFixed(3)),
    pid.unit,
    pid.min,
    pid.max,
  ];
}

interface PidDisplay {
  labelKey?: string;
  /** Upper end of the gauge, in the metric unit; the sensor limit when absent. */
  scaleMax?: number;
  warning?: number;
  danger?: number;
}

export const PID = {
  ENGINE_LOAD: 0x04,
  COOLANT_TEMP: 0x05,
  RPM: 0x0c,
  SPEED: 0x0d,
  INTAKE_AIR_TEMP: 0x0f,
  MAF_RATE: 0x10,
  FUEL_LEVEL: 0x2f,
  CONTROL_MODULE_VOLTAGE: 0x42,
} as const;

const PID_DISPLAY: Record<number, PidDisplay> = {
  [PID.ENGINE_LOAD]: { labelKey: "dashboard.load", warning: 80, danger: 95 },
  [PID.COOLANT_TEMP]: { labelKey: "dashboard.coolant", scaleMax: 150, warning: 100, danger: 110 },
  [PID.RPM]: { labelKey: "dashboard.rpm", scaleMax: 8000, warning: 6500, danger: 7500 },
  [PID.SPEED]: { labelKey: "dashboard.speed", scaleMax: 260 },
  [PID.INTAKE_AIR_TEMP]: { labelKey: "dashboard.intake", scaleMax: 150 },
  [PID.MAF_RATE]: { labelKey: "dashboard.maf" },
  [PID.FUEL_LEVEL]: { labelKey: "dashboard.fuel" },
  [PID.CONTROL_MODULE_VOLTAGE]: { labelKey: "dashboard.battery", scaleMax: 16 },
};

export function pidDisplay(pid: PidValue): Required<Pick<PidDisplay, "scaleMax">> & PidDisplay & { scaleMin: number } {
  const display = PID_DISPLAY[pid.pid] ?? {};
  const scaleMin = pid.min;
  const scaleMax = Math.max(display.scaleMax ?? pid.max, scaleMin + 1);
  return { ...display, scaleMin, scaleMax };
}
