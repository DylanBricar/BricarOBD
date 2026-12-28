import { Search, Download, ListChecks, Play, Pause, Circle } from "lucide-react";
import { cn } from "@/lib/utils";

interface LiveDataToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  showPidSelector: boolean;
  onTogglePidSelector: () => void;
  selectedPidsCount: number;
  totalPidsCount: number;
  refreshRate: number;
  onRefreshRateChange: (ms: number) => void;
  isActive: boolean;
  onTogglePolling: () => void;
  isRecording: boolean;
  recordingDuration: number;
  onStartRecording: () => void;
  onStopRecording: () => void;
  pidDataSize: number;
  onExportCSV: () => void;
  t: (key: string) => string;
}

const REFRESH_OPTIONS = [
  { label: "0.5 s", value: 500 },
  { label: "1 s", value: 1000 },
  { label: "2 s", value: 2000 },
  { label: "5 s", value: 5000 },
];

export default function LiveDataToolbar({
  search,
  onSearchChange,
  showPidSelector,
  onTogglePidSelector,
  selectedPidsCount,
  totalPidsCount,
  refreshRate,
  onRefreshRateChange,
  isActive,
  onTogglePolling,
  isRecording,
  recordingDuration,
  onStartRecording,
  onStopRecording,
  pidDataSize,
  onExportCSV,
  t,
}: LiveDataToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* Search */}
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-obd-text-muted" />
        <input
          type="search"
          aria-label={t("liveData.search")}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={t("liveData.search")}
          className="input-field pl-9 w-60 text-xs h-[34px]"
        />
      </div>

      {/* PID Selector toggle */}
      <button
        onClick={onTogglePidSelector}
        aria-expanded={showPidSelector}
        title={t("liveData.selectParameters")}
        className={cn(
          "h-[34px] px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-colors",
          showPidSelector
            ? "bg-obd-accent/20 text-obd-accent border-obd-accent/30"
            : "bg-obd-border/20 text-obd-text-muted border-obd-border/30 hover:bg-obd-border/40"
        )}
      >
        <ListChecks size={14} aria-hidden="true" />
        <span className="sr-only">{t("liveData.selectParameters")}</span>
        <span>{selectedPidsCount}/{totalPidsCount}</span>
      </button>

      {/* Refresh Rate */}
      <select
        value={refreshRate}
        aria-label={t("liveData.refreshRate")}
        onChange={(e) => onRefreshRateChange(Number(e.target.value))}
        className="input-field text-xs h-[34px] w-20"
      >
        {REFRESH_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>

      {/* Start/Pause */}
      <button
        onClick={onTogglePolling}
        className={cn(
          "h-[34px] px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors",
          isActive
            ? "bg-obd-warning/20 text-obd-warning border border-obd-warning/30"
            : "bg-obd-accent/20 text-obd-accent border border-obd-accent/30"
        )}
      >
        {isActive ? <Pause size={14} /> : <Play size={14} />}
        {isActive ? t("liveData.pause") : t("liveData.start")}
      </button>

      {/* Record */}
      <button
        onClick={isRecording ? onStopRecording : onStartRecording}
        className={cn(
          "h-[34px] px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors border",
          isRecording
            ? "bg-obd-danger/20 text-obd-danger border-obd-danger/30"
            : "bg-obd-border/20 text-obd-text-muted border-obd-border/30 hover:bg-obd-border/40"
        )}
      >
        <Circle size={8} className={cn(isRecording && "fill-current")} />
        {isRecording ? `${t("liveData.stop")} (${recordingDuration}s)` : t("liveData.record")}
      </button>

      {/* Export CSV */}
      <button
        onClick={onExportCSV}
        disabled={pidDataSize === 0}
        className={cn("h-[34px] px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 border bg-obd-border/20 text-obd-text-muted border-obd-border/30 hover:bg-obd-border/40", pidDataSize === 0 && "opacity-40")}
      >
        <Download size={14} />
        CSV
      </button>
    </div>
  );
}
