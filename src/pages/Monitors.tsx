import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MonitorCheck, CheckCircle2, CircleDashed, MinusCircle, RefreshCw } from "lucide-react";
import ReadNotice from "@/components/ReadNotice";
import type { MonitorStatus, ReadState } from "@/stores/vehicle";
import { cn } from "@/lib/utils";

interface MonitorsProps {
  monitors: MonitorStatus[];
  readState: ReadState;
  onRefresh: () => Promise<void>;
}

const STATES = {
  complete: { icon: CheckCircle2, className: "text-obd-success", labelKey: "monitors.complete" },
  incomplete: { icon: CircleDashed, className: "text-obd-warning", labelKey: "monitors.incomplete" },
  notAvailable: { icon: MinusCircle, className: "text-obd-text-muted", labelKey: "monitors.notAvailable" },
} as const;

type MonitorState = keyof typeof STATES;

const stateOf = (monitor: MonitorStatus): MonitorState => {
  if (!monitor.available) return "notAvailable";
  return monitor.complete ? "complete" : "incomplete";
};

export default function Monitors({ monitors, readState, onRefresh }: MonitorsProps) {
  const { t } = useTranslation();
  const [isLoading, setIsLoading] = useState(false);
  const counts: Record<MonitorState, number> = { complete: 0, incomplete: 0, notAvailable: 0 };
  for (const monitor of monitors) counts[stateOf(monitor)] += 1;
  const summary = counts.incomplete > 0 ? "incomplete" : counts.complete > 0 ? "complete" : "notAvailable";
  const SummaryIcon = STATES[summary].icon;

  const handleRefresh = async () => {
    setIsLoading(true);
    await onRefresh();
    setIsLoading(false);
  };

  return (
    <div className="space-y-6 p-4 animate-slide-in md:p-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-obd-accent/20 bg-obd-accent/10">
            <MonitorCheck className="text-obd-accent" size={20} aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">{t("monitors.title")}</h2>
            <p className="text-xs text-obd-text-muted">{t("monitors.emissionTestStatus")}</p>
          </div>
        </div>
        <button onClick={() => void handleRefresh()} disabled={isLoading} className="btn-accent flex items-center gap-1.5 text-xs disabled:opacity-60">
          <RefreshCw size={14} className={cn(isLoading && "animate-spin")} aria-hidden="true" />
          {t("common.refresh")}
        </button>
      </div>

      {readState.status === "failed" && <ReadNotice error={readState.error} />}

      {monitors.length === 0 && readState.status !== "failed" && (
        <p className="glass-card p-8 text-center text-sm text-obd-text-muted">{t("dashboard.noData")}</p>
      )}

      {monitors.length > 0 && (
        <>
          <div className="glass-card flex items-center gap-4 p-4" role="status">
            <SummaryIcon size={32} className={cn("flex-shrink-0", STATES[summary].className)} aria-hidden="true" />
            <div className="space-y-1">
              <h3 className="text-sm font-semibold">{t(`monitors.summary.${summary}`)}</h3>
              <p className="text-xs text-obd-text-muted">
                {t("monitors.readySummary", {
                  completed: counts.complete, incomplete: counts.incomplete, notAvailable: counts.notAvailable,
                })}
              </p>
              <p className="text-xs text-obd-text-muted">{t("monitors.refreshHint")}</p>
            </div>
          </div>

          <ul className="space-y-2">
            {monitors.map((monitor) => {
              const { icon: Icon, className, labelKey } = STATES[stateOf(monitor)];
              return (
                <li key={monitor.nameKey} className="glass-card flex items-start gap-3 p-4">
                  <Icon size={20} className={cn("mt-0.5 flex-shrink-0", className)} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-obd-text">{t(monitor.nameKey)}</p>
                    {monitor.descriptionKey && (
                      <p className="mt-0.5 text-xs text-obd-text-muted">{t(monitor.descriptionKey)}</p>
                    )}
                  </div>
                  <span className={cn("text-xs font-medium", className)}>{t(labelKey)}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
