import { useTranslation } from "react-i18next";
import type { PidValue } from "@/stores/vehicle";
import { observedRange } from "@/lib/pidSamples";
import { pidDisplay } from "@/lib/livedata";
import { convertValue, formatMeasure, type UnitSystem } from "@/lib/units";
import { cn } from "@/lib/utils";

export type PidSort = "name" | "value";

interface PidTableProps {
  pids: PidValue[];
  unitSystem: UnitSystem;
  sortBy: PidSort;
  onSort: (sort: PidSort) => void;
  selectedPid: number | null;
  onSelect: (pid: number | null) => void;
  emptyText: string;
}

function PidRow({ pid, unitSystem, isSelected, onClick }: {
  pid: PidValue;
  unitSystem: UnitSystem;
  isSelected: boolean;
  onClick: () => void;
}) {
  const { scaleMin, scaleMax } = pidDisplay(pid);
  const percent = Math.min(100, Math.max(0, ((pid.value - scaleMin) / (scaleMax - scaleMin)) * 100));
  const shown = convertValue(pid.value, pid.unit, unitSystem);
  const range = observedRange(pid.samples ?? [], pid.value);
  const format = (value: number) => formatMeasure(convertValue(value, pid.unit, unitSystem).value, shown.unit);

  return (
    <button
      onClick={onClick}
      aria-pressed={isSelected}
      className={cn("data-row w-full border-l-2 border-l-transparent text-left", isSelected && "border-l-obd-accent bg-obd-accent/5")}
    >
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-xs text-obd-text">{pid.name}</span>
        <span className="mt-1 block h-1 w-full max-w-[120px] rounded-full bg-obd-border/50">
          <span className="block h-full rounded-full bg-obd-accent/70" style={{ width: `${percent}%` }} />
        </span>
      </span>
      <span className="w-28 text-right font-mono text-xs text-obd-text">
        {formatMeasure(shown.value, shown.unit)} <span className="font-sans text-obd-text-muted">{shown.unit}</span>
      </span>
      <span className="hidden w-20 text-right font-mono text-xs text-obd-text-muted sm:block">{format(range.min)}</span>
      <span className="hidden w-20 text-right font-mono text-xs text-obd-text-muted sm:block">{format(range.max)}</span>
    </button>
  );
}

/** Min and max are the values measured since the connection, not the limits of the sensor. */
export default function PidTable(props: PidTableProps) {
  const { t } = useTranslation();
  const { pids, sortBy, onSort, selectedPid, onSelect } = props;
  const sortClass = (sort: PidSort) => (sortBy === sort ? "text-obd-accent" : undefined);

  return (
    <div className="glass-card flex min-h-64 flex-1 flex-col overflow-hidden">
      <div className="flex items-center border-b border-obd-border/30 px-4 py-2.5 text-xs font-semibold text-obd-text-muted">
        <button onClick={() => onSort("name")} aria-pressed={sortBy === "name"} className={cn("-my-1 flex-1 py-1 text-left", sortClass("name"))}>
          {t("liveData.parameter")}
        </button>
        <button onClick={() => onSort("value")} aria-pressed={sortBy === "value"} className={cn("-my-1 w-28 py-1 text-right", sortClass("value"))}>
          {t("liveData.value")}
        </button>
        <span className="hidden w-20 text-right sm:block">{t("liveData.min")}</span>
        <span className="hidden w-20 text-right sm:block">{t("liveData.max")}</span>
      </div>
      <div className="flex-1 overflow-y-auto">
        {pids.length === 0 && <p className="px-4 py-12 text-center text-sm text-obd-text-muted">{props.emptyText}</p>}
        {pids.map((pid) => (
          <PidRow
            key={pid.pid}
            pid={pid}
            unitSystem={props.unitSystem}
            isSelected={pid.pid === selectedPid}
            onClick={() => onSelect(pid.pid === selectedPid ? null : pid.pid)}
          />
        ))}
      </div>
    </div>
  );
}
