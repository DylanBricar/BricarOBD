import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Clock, Download, Trash2, FileText, Search } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { cn } from "@/lib/utils";
import { matchesSession, toSession, type Session, type StoredSession } from "@/lib/sessions";
import { useToast } from "@/hooks/useToast";
import { useCsvExport } from "@/hooks/useCsvExport";
import { Toast } from "@/components/Toast";
import Dialog from "@/components/Dialog";
import ReadNotice from "@/components/ReadNotice";
import SessionDetail from "@/components/history/SessionDetail";

export default function History() {
  const { t, i18n } = useTranslation();
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const { toast, showToast, dismissToast } = useToast();
  const exportCsv = useCsvExport(showToast);

  useEffect(() => {
    let cancelled = false;
    invoke<StoredSession[]>("get_sessions_cmd")
      .then((stored) => {
        if (!cancelled) setSessions(stored.map(toSession));
      })
      .catch((e) => {
        if (!cancelled) setLoadError(String(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const count = sessions?.length ?? 0;
  const selected = sessions?.find((session) => session.id === selectedId);
  const visible = useMemo(
    () => (sessions ?? []).filter((session) => matchesSession(session, searchQuery)),
    [sessions, searchQuery],
  );
  const dateLabel = useCallback(
    (session: Session) =>
      session.date.toLocaleString(i18n.language === "fr" ? "fr-FR" : "en-US", { dateStyle: "medium", timeStyle: "short" }),
    [i18n.language],
  );

  const handleExport = (exported: Session[]) => exportCsv("bricarobd_sessions", [
    ["Date", "Vehicle", "DtcCount", "DtcCodes"].map((column) => t(`history.csv${column}`)),
    ...exported.map((session) => [
      session.date.toISOString(), session.vehicle, session.dtcCount ?? t("dtc.notRead"), session.dtcCodes.join("; "),
    ]),
  ], false);

  const handleDelete = async (id: number) => {
    setDeletingId(null);
    try {
      await invoke("delete_session_cmd", { id });
      setSessions((previous) => previous?.filter((session) => session.id !== id) ?? null);
      showToast(t("history.deleted"));
    } catch (e) {
      showToast(`${t("common.error")}: ${String(e)}`, "error");
    }
  };

  const emptyKey = sessions === null ? "common.loading" : count === 0 ? "history.noSession" : "common.noResults";

  return (
    <div className="flex min-h-full flex-col space-y-4 p-4 animate-slide-in md:h-full md:p-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-obd-accent/20 bg-obd-accent/10">
            <Clock className="text-obd-accent" size={20} aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">{t("history.title")}</h2>
            <p className="text-xs text-obd-text-muted">{t("history.sessionCount", { count })}</p>
          </div>
        </div>
        <button
          onClick={() => void handleExport(sessions ?? [])}
          disabled={count === 0}
          className="btn-accent flex items-center gap-1.5 text-xs disabled:opacity-40"
        >
          <Download size={14} aria-hidden="true" />
          {t("history.exportAll")}
        </button>
      </div>

      {loadError !== null && <ReadNotice error={loadError} />}

      {loadError === null && (
        <div className="flex flex-1 flex-col gap-4 md:min-h-0 md:flex-row">
          <div className="glass-card flex min-h-48 flex-1 flex-col overflow-hidden">
            {count > 0 && (
              <div className="relative border-b border-obd-border/20 p-3">
                <Search size={14} className="absolute left-6 top-1/2 -translate-y-1/2 text-obd-text-muted" aria-hidden="true" />
                <input
                  type="search"
                  placeholder={t("common.search")}
                  aria-label={t("common.search")}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="input-field w-full pl-9"
                />
              </div>
            )}
            <div className="flex-1 overflow-y-auto">
              {visible.length === 0 && (
                <div className="flex flex-col items-center py-12 text-obd-text-muted">
                  <FileText size={32} strokeWidth={1} className="mb-3 opacity-40" aria-hidden="true" />
                  <p className="text-sm">{t(emptyKey)}</p>
                </div>
              )}
              {visible.map((session) => (
                <button
                  key={session.id}
                  onClick={() => setSelectedId(session.id === selectedId ? null : session.id)}
                  aria-pressed={session.id === selectedId}
                  className={cn("data-row w-full gap-3 text-left", session.id === selectedId && "bg-obd-accent/5")}
                >
                  <FileText size={18} className="flex-shrink-0 text-obd-accent" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-obd-text">{session.vehicle}</span>
                    <span className="block text-xs text-obd-text-muted">{dateLabel(session)}</span>
                  </span>
                  {session.dtcCount !== null && session.dtcCount > 0 && (
                    <span className="badge-warning">{t("dtc.codeCount", { count: session.dtcCount })}</span>
                  )}
                </button>
              ))}
            </div>
          </div>
          {selected && (
            <SessionDetail
              session={selected}
              dateLabel={dateLabel(selected)}
              onExport={() => void handleExport([selected])}
              onDelete={() => setDeletingId(selected.id)}
            />
          )}
        </div>
      )}

      {deletingId !== null && (
        <Dialog role="alertdialog" labelledBy="history-delete-title" onClose={() => setDeletingId(null)}>
          <h3 id="history-delete-title" className="text-lg font-semibold">{t("history.confirmDelete")}</h3>
          <p className="text-sm text-obd-text-secondary">{t("history.confirmDeleteMsg")}</p>
          <div className="flex justify-end gap-3">
            <button onClick={() => setDeletingId(null)} className="btn-ghost">{t("common.cancel")}</button>
            <button onClick={() => void handleDelete(deletingId)} className="btn-danger flex items-center gap-1.5">
              <Trash2 size={14} aria-hidden="true" />
              {t("history.delete")}
            </button>
          </div>
        </Dialog>
      )}
      {toast && <Toast message={toast.message} type={toast.type} onDismiss={dismissToast} />}
    </div>
  );
}
