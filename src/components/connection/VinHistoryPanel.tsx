import { Clock, Car, Trash2, X } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";

interface VinHistoryEntry {
  vin: string;
  make: string;
  model: string;
  year: number;
  lastSeen: number;
}

interface VinHistoryPanelProps {
  vinHistory: VinHistoryEntry[];
  onSelectVin: (vin: string) => void;
  onRemoveFromHistory: (vin: string) => void;
  onCacheCleared?: () => void;
  onError?: (message: string) => void;
  isDisabled?: boolean;
  t: (key: string) => string;
  language: string;
}

export default function VinHistoryPanel({
  vinHistory,
  onSelectVin,
  onRemoveFromHistory,
  onCacheCleared,
  onError,
  isDisabled = false,
  t,
  language,
}: VinHistoryPanelProps) {
  const handleClearCache = async (vin: string) => {
    try {
      await invoke("clear_vin_cache", { vin });
      onCacheCleared?.();
    } catch (e) {
      onError?.(String(e));
    }
  };

  return (
    <div className="glass-card p-5 space-y-3">
      <h3 className="text-sm font-semibold text-obd-text-secondary flex items-center gap-2">
        <Clock size={14} />
        {t("connection.vinHistory")}
      </h3>
      <div className="space-y-1.5">
        {vinHistory.map((entry) => (
          <div key={entry.vin} className="flex items-center gap-1 rounded-lg bg-obd-text/[0.04]">
            <button
              onClick={() => onSelectVin(entry.vin)}
              disabled={isDisabled}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-obd-text/[0.04] disabled:cursor-not-allowed"
            >
              <Car size={14} className="flex-shrink-0 text-obd-accent" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-medium text-obd-text">
                  {entry.make}{entry.model ? ` ${entry.model}` : ""} {entry.year > 0 && <span className="text-obd-text-muted">({entry.year})</span>}
                </span>
                <span className="block truncate font-mono text-xs text-obd-text-muted">{entry.vin}</span>
              </span>
              <span className="text-xs text-obd-text-muted">
                {new Date(entry.lastSeen).toLocaleDateString(language === "fr" ? "fr-FR" : "en-US")}
              </span>
            </button>
            <button
              onClick={() => void handleClearCache(entry.vin)}
              className="rounded p-2 text-obd-text-muted transition-colors hover:bg-obd-warning/10 hover:text-obd-warning"
              title={t("connection.clearCache")}
              aria-label={`${t("connection.clearCache")} : ${entry.vin}`}
            >
              <Trash2 size={12} />
            </button>
            <button
              onClick={() => onRemoveFromHistory(entry.vin)}
              className="rounded p-2 text-obd-text-muted transition-colors hover:bg-obd-danger/10 hover:text-obd-danger"
              title={t("connection.removeFromHistory")}
              aria-label={`${t("connection.removeFromHistory")} : ${entry.vin}`}
            >
              <X size={12} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
