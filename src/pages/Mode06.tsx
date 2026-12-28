import { useTranslation } from "react-i18next";
import { FlaskConical, CheckCircle2, XCircle, Loader2, Download } from "lucide-react";
import ReadNotice from "@/components/ReadNotice";
import { Toast } from "@/components/Toast";
import { useCsvExport } from "@/hooks/useCsvExport";
import { useToast } from "@/hooks/useToast";
import { cn } from "@/lib/utils";
import type { Mode06Result, ReadState } from "@/stores/vehicle";

interface Mode06Props {
  results: Mode06Result[];
  readState: ReadState;
  isLoading: boolean;
}

const formatLimit = (limit: number | null) => (limit === null ? "—" : String(Number(limit.toFixed(3))));

function ResultBadge({ passed, t }: { passed: boolean; t: (key: string) => string }) {
  const Icon = passed ? CheckCircle2 : XCircle;
  return (
    <span className={passed ? "badge-success gap-1" : "badge-danger gap-1"}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {t(passed ? "mode06.passed" : "mode06.failed")}
    </span>
  );
}

export default function Mode06({ results, readState, isLoading }: Mode06Props) {
  const { t } = useTranslation();
  const { toast, showToast, dismissToast } = useToast();
  const exportCsv = useCsvExport(showToast);
  const passCount = results.filter((result) => result.passed).length;
  const failCount = results.length - passCount;

  const handleExport = () => exportCsv("bricarobd_mode06", [
    ["Tid", "Mid", "Name", "Value", "Unit", "Min", "Max", "Status"].map((column) => t(`mode06.csv${column}`)),
    ...results.map((r) => [
      r.tid, r.mid, r.name, r.testValue, r.unit, r.minLimit ?? "", r.maxLimit ?? "",
      t(r.passed ? "mode06.csvPass" : "mode06.csvFail"),
    ]),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <FlaskConical className="h-5 w-5 text-obd-accent" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-obd-text">{t("mode06.title")}</h3>
            <p className="text-xs text-obd-text-muted">{t("mode06.subtitle")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {results.length > 0 && (
            <button onClick={() => void handleExport()} className="btn-ghost flex items-center gap-1.5 text-xs">
              <Download size={14} aria-hidden="true" />
              {t("common.export")}
            </button>
          )}
          {isLoading && <Loader2 className="h-5 w-5 animate-spin text-obd-accent" aria-hidden="true" />}
        </div>
      </div>

      {readState.status === "failed" && <ReadNotice error={readState.error} />}

      {results.length > 0 && (
        <div className="flex gap-3">
          <span className="badge-success">{t("mode06.passCount", { count: passCount })}</span>
          {failCount > 0 && <span className="badge-danger">{t("mode06.failCount", { count: failCount })}</span>}
        </div>
      )}

      {results.length === 0 && !isLoading && readState.status !== "failed" && (
        <div className="glass-card p-8 text-center">
          <FlaskConical className="mx-auto mb-3 h-10 w-10 text-obd-text-muted opacity-40" aria-hidden="true" />
          <p className="text-sm text-obd-text-muted">
            {t(readState.status === "done" ? "mode06.noneReported" : "mode06.noResults")}
          </p>
        </div>
      )}

      {results.length > 0 && (
        <div className="glass-card overflow-x-auto">
          <table className="w-full min-w-[30rem] text-xs">
            <thead>
              <tr className="border-b border-obd-border/30 text-obd-text-muted">
                <th scope="col" className="p-2.5 text-left font-medium">{t("mode06.testName")}</th>
                <th scope="col" className="p-2.5 text-right font-medium">{t("mode06.testValue")}</th>
                <th scope="col" className="p-2.5 text-right font-medium">{t("mode06.minLimit")}</th>
                <th scope="col" className="p-2.5 text-right font-medium">{t("mode06.maxLimit")}</th>
                <th scope="col" className="p-2.5 text-center font-medium">{t("mode06.status")}</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r, i) => (
                <tr key={`${r.tid}-${r.mid}-${i}`} className={cn("border-b border-obd-border/10", !r.passed && "bg-obd-danger/10")}>
                  <td className="p-2.5 text-obd-text">{r.name}</td>
                  <td className="whitespace-nowrap p-2.5 text-right font-mono text-obd-text">
                    {formatLimit(r.testValue)} <span className="text-obd-text-muted">{r.unit}</span>
                  </td>
                  <td className="p-2.5 text-right font-mono text-obd-text-muted">{formatLimit(r.minLimit)}</td>
                  <td className="p-2.5 text-right font-mono text-obd-text-muted">{formatLimit(r.maxLimit)}</td>
                  <td className="p-2.5 text-center"><ResultBadge passed={r.passed} t={t} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {toast && <Toast message={toast.message} type={toast.type} onDismiss={dismissToast} />}
    </div>
  );
}
