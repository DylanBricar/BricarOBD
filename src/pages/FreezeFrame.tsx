import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Camera, AlertTriangle, Loader2, Download } from "lucide-react";
import ReadNotice from "@/components/ReadNotice";
import { Toast } from "@/components/Toast";
import { useCsvExport } from "@/hooks/useCsvExport";
import { useToast } from "@/hooks/useToast";
import { convertValue, formatMeasure, useUnitSystem } from "@/lib/units";
import { cn } from "@/lib/utils";
import type { FreezeFrameData, ReadState } from "@/stores/vehicle";

interface FreezeFrameProps {
  data: FreezeFrameData[];
  readState: ReadState;
  isLoading: boolean;
}

export default function FreezeFrame({ data, readState, isLoading }: FreezeFrameProps) {
  const { t } = useTranslation();
  const { system } = useUnitSystem();
  const { toast, showToast, dismissToast } = useToast();
  const exportCsv = useCsvExport(showToast);
  const [selectedFrame, setSelectedFrame] = useState(0);
  const frame = data[selectedFrame] ?? data[0];

  const handleExport = () => exportCsv(`bricarobd_freezeframe_${frame.frameNumber}`, [
    ["Pid", "Name", "Value", "Unit"].map((column) => t(`freezeFrame.csv${column}`)),
    ...frame.pids.map((pid) => [pid.pid, pid.name, pid.value, pid.unit]),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Camera className="h-5 w-5 text-obd-accent" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-obd-text">{t("freezeFrame.title")}</h3>
            <p className="text-xs text-obd-text-muted">{t("freezeFrame.subtitle")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {frame && frame.pids.length > 0 && (
            <button onClick={() => void handleExport()} className="btn-ghost flex items-center gap-1.5 text-xs">
              <Download size={14} aria-hidden="true" />
              {t("common.export")}
            </button>
          )}
          {isLoading && <Loader2 className="h-5 w-5 animate-spin text-obd-accent" aria-hidden="true" />}
        </div>
      </div>

      {readState.status === "failed" && <ReadNotice error={readState.error} />}

      {!frame && !isLoading && readState.status !== "failed" && (
        <div className="glass-card p-8 text-center">
          <Camera className="mx-auto mb-3 h-10 w-10 text-obd-text-muted opacity-40" aria-hidden="true" />
          <p className="text-sm text-obd-text-muted">
            {t(readState.status === "done" ? "freezeFrame.noDtcTrigger" : "freezeFrame.notRead")}
          </p>
        </div>
      )}

      {frame && (
        <div className="space-y-3">
          {data.length > 1 && (
            <div className="flex gap-2 border-b border-obd-border/30">
              {data.map((entry, index) => (
                <button
                  key={entry.frameNumber}
                  onClick={() => setSelectedFrame(index)}
                  aria-pressed={entry === frame}
                  className={cn(
                    "border-b-2 px-3 py-2 text-xs font-medium transition-colors",
                    entry === frame ? "border-obd-accent text-obd-accent" : "border-transparent text-obd-text-muted hover:text-obd-text",
                  )}
                >
                  {t("freezeFrame.frame", { n: index + 1 })}
                </button>
              ))}
            </div>
          )}

          <div className="glass-card flex items-center gap-3 p-3">
            <AlertTriangle className="h-4 w-4 text-obd-danger" aria-hidden="true" />
            <span className="text-xs text-obd-text-muted">{t("freezeFrame.triggeredBy")}</span>
            <span className="badge-danger font-mono font-bold">{frame.dtcCode}</span>
          </div>

          {frame.pids.length > 0 ? (
            <div className="glass-card overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-obd-border/30 text-obd-text-muted">
                    <th scope="col" className="p-2.5 text-left font-medium">{t("freezeFrame.parameter")}</th>
                    <th scope="col" className="p-2.5 text-right font-medium">{t("freezeFrame.value")}</th>
                  </tr>
                </thead>
                <tbody>
                  {frame.pids.map((pid) => {
                    const shown = convertValue(pid.value, pid.unit, system);
                    return (
                      <tr key={pid.pid} className="border-b border-obd-border/10">
                        <td className="p-2.5 text-obd-text">{pid.name}</td>
                        <td className="p-2.5 text-right font-mono text-obd-text">
                          {formatMeasure(shown.value, shown.unit)} <span className="text-obd-text-muted">{shown.unit}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="glass-card p-4 text-center text-xs text-obd-text-muted">{t("freezeFrame.noFrameData")}</p>
          )}
        </div>
      )}
      {toast && <Toast message={toast.message} type={toast.type} onDismiss={dismissToast} />}
    </div>
  );
}
