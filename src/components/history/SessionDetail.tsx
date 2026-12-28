import { Download, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Session } from "@/lib/sessions";

interface SessionDetailProps {
  session: Session;
  dateLabel: string;
  onExport: () => void;
  onDelete: () => void;
}

export default function SessionDetail({ session, dateLabel, onExport, onDelete }: SessionDetailProps) {
  const { t } = useTranslation();
  const countKey = session.dtcCount === null ? "dtc.notRead" : session.dtcCount === 0 ? "dtc.noCode" : null;

  return (
    <section className="glass-card w-full space-y-4 overflow-y-auto p-5 md:w-80">
      <div>
        <h3 className="font-semibold text-obd-text">{session.vehicle}</h3>
        <p className="mt-1 text-xs text-obd-text-muted">{dateLabel}</p>
      </div>
      <div className="space-y-1.5">
        <h4 className="text-xs font-semibold text-obd-text-secondary">{t("dtc.title")}</h4>
        {countKey
          ? <p className="text-sm text-obd-text">{t(countKey)}</p>
          : <p className="text-sm text-obd-text">{t("dtc.codeCount", { count: session.dtcCount })}</p>}
        <ul className="flex flex-wrap gap-1.5">
          {session.dtcCodes.map((code) => <li key={code} className="badge-warning font-mono">{code}</li>)}
        </ul>
      </div>
      <div className="space-y-2 border-t border-obd-border/30 pt-3">
        <button onClick={onExport} className="btn-accent flex w-full items-center justify-center gap-1.5 text-xs">
          <Download size={14} aria-hidden="true" />
          {t("history.export")}
        </button>
        <button onClick={onDelete} className="btn-danger flex w-full items-center justify-center gap-1.5 text-xs">
          <Trash2 size={14} aria-hidden="true" />
          {t("history.delete")}
        </button>
      </div>
    </section>
  );
}
