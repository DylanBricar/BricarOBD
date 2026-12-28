import { useState } from "react";
import { useTranslation } from "react-i18next";
import LiveChart from "@/components/charts/LiveChart";
import { StatRow } from "@/components/livedata/StatRow";
import { observedRange, samplesWithin } from "@/lib/pidSamples";
import { convertValue, decimalsFor, type UnitSystem } from "@/lib/units";
import { cn } from "@/lib/utils";
import type { PidValue } from "@/stores/vehicle";

const RANGES = [
  { label: "30 s", durationMs: 30_000 },
  { label: "1 min", durationMs: 60_000 },
  { label: "5 min", durationMs: 300_000 },
  { label: null, durationMs: Infinity },
];

export default function PidDetail({ pid, unitSystem }: { pid: PidValue; unitSystem: UnitSystem }) {
  const { t } = useTranslation();
  const [durationMs, setDurationMs] = useState(RANGES[1].durationMs);
  const samples = samplesWithin(pid.samples ?? [], durationMs);
  const range = observedRange(samples, pid.value);
  const { unit } = convertValue(pid.value, pid.unit, unitSystem);
  const decimals = Math.max(1, decimalsFor(unit));
  const convert = (value: number) => convertValue(value, pid.unit, unitSystem).value;
  const stats = [
    { labelKey: "liveData.current", value: pid.value },
    { labelKey: "liveData.minimum", value: range.min },
    { labelKey: "liveData.maximum", value: range.max },
    { labelKey: "liveData.average", value: range.average },
  ];

  return (
    <div className="w-full space-y-4 md:w-80">
      <div className="flex gap-1.5">
        {RANGES.map((option) => (
          <button
            key={option.durationMs}
            onClick={() => setDurationMs(option.durationMs)}
            aria-pressed={option.durationMs === durationMs}
            className={cn(
              "flex-1 rounded px-2 py-1.5 text-xs font-medium transition-colors",
              option.durationMs === durationMs
                ? "bg-obd-accent text-obd-bg"
                : "bg-obd-border/20 text-obd-text-muted hover:bg-obd-border/40",
            )}
          >
            {option.label ?? t("liveData.all")}
          </button>
        ))}
      </div>
      <LiveChart data={samples.map((sample) => convert(sample.value))} label={pid.name} unit={unit} decimals={decimals} height={200} />
      <div className="glass-card space-y-2 p-4">
        <h3 className="text-xs font-semibold text-obd-text-secondary">{t("liveData.statistics")}</h3>
        {stats.map((stat) => (
          <StatRow key={stat.labelKey} label={t(stat.labelKey)} value={convert(stat.value).toFixed(decimals)} unit={unit} />
        ))}
      </div>
    </div>
  );
}
