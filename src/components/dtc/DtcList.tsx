import { ChevronRight, Clock, History, Lock, ShieldAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DtcCode, DtcHistoryEntry } from "@/stores/vehicle";
import { historyKey } from "@/lib/dtcKeys";
import { isUnknownVehicle } from "@/stores/dtcHistory";
import { cn } from "@/lib/utils";

const statusIcon = {
  active: <ShieldAlert size={14} className="text-obd-danger" aria-hidden="true" />,
  pending: <Clock size={14} className="text-obd-warning" aria-hidden="true" />,
  permanent: <Lock size={14} className="text-obd-info" aria-hidden="true" />,
};

const statusBadge = { active: "badge-danger", pending: "badge-warning", permanent: "badge-info" };

interface DtcListProps {
  dtcs: DtcCode[];
  history: DtcHistoryEntry[];
  selected: string | null;
  onSelect: (key: string | null) => void;
}

export default function DtcList({ dtcs, history, selected, onSelect }: DtcListProps) {
  const { t } = useTranslation();
  const toggle = (key: string) => onSelect(key === selected ? null : key);

  return (
    <div className="flex-1 overflow-y-auto">
      {dtcs.map((dtc) => (
        <button
          key={`${dtc.code}-${dtc.status}`}
          onClick={() => toggle(dtc.code)}
          aria-pressed={selected === dtc.code}
          className={cn("data-row w-full gap-3 text-left", selected === dtc.code && "bg-obd-accent/5")}
        >
          {statusIcon[dtc.status]}
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="font-mono text-sm font-semibold text-obd-text">{dtc.code}</span>
              <span className={statusBadge[dtc.status]}>{t(`dtc.${dtc.status}`)}</span>
            </span>
            <span className="mt-0.5 line-clamp-2 text-xs text-obd-text-muted">{dtc.description}</span>
          </span>
          <span className="hidden text-xs text-obd-text-muted sm:block">{dtc.source}</span>
          <ChevronRight size={14} className="text-obd-text-muted" aria-hidden="true" />
        </button>
      ))}

      <HistorySection
        title={t("dtc.historyTitle")}
        entries={history.filter((entry) => !isUnknownVehicle(entry))}
        selected={selected}
        onToggle={toggle}
      />
      <HistorySection
        title={t("dtc.historyUnknownVehicle")}
        entries={history.filter(isUnknownVehicle)}
        selected={selected}
        onToggle={toggle}
      />
    </div>
  );
}

interface HistorySectionProps {
  title: string;
  entries: DtcHistoryEntry[];
  selected: string | null;
  onToggle: (key: string) => void;
}

function HistorySection({ title, entries, selected, onToggle }: HistorySectionProps) {
  const { i18n } = useTranslation();
  const locale = i18n.language === "fr" ? "fr-FR" : "en-US";
  if (entries.length === 0) return null;

  return (
    <section aria-label={title}>
      <h3 className="flex items-center gap-2 border-t border-obd-border/30 bg-obd-surface/30 px-4 py-2 text-xs font-semibold text-obd-text-secondary">
        <History size={12} aria-hidden="true" />
        {title} ({entries.length})
      </h3>
      {entries.map((entry) => {
        const key = historyKey(entry);
        return (
          <button
            key={key}
            onClick={() => onToggle(key)}
            aria-pressed={selected === key}
            className={cn("data-row w-full gap-3 text-left", selected === key && "bg-obd-accent/5")}
          >
            <Clock size={14} className="text-obd-text-muted" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="font-mono text-sm font-semibold text-obd-text-secondary">{entry.code}</span>
              <span className="mt-0.5 line-clamp-2 text-xs text-obd-text-muted">{entry.description}</span>
            </span>
            <span className="text-xs text-obd-text-muted">{new Date(entry.seenAt).toLocaleDateString(locale)}</span>
            <ChevronRight size={14} className="text-obd-text-muted" aria-hidden="true" />
          </button>
        );
      })}
    </section>
  );
}
