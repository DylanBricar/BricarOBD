import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { openUrl } from "@tauri-apps/plugin-opener";
import { AlertTriangle, CheckCircle2, Download, RefreshCw, Search, Trash2 } from "lucide-react";
import type { DtcCode, useVehicleData } from "@/stores/vehicle";
import type { VehicleInfo } from "@/stores/connection";
import type { useDtcActions } from "@/hooks/useDtcActions";
import { cn } from "@/lib/utils";
import { historyKey } from "@/lib/dtcKeys";
import { isUnknownVehicle } from "@/stores/dtcHistory";
import { dtcSearchUrl, type SearchPlatform } from "@/lib/webSearch";
import { useToast } from "@/hooks/useToast";
import { useCsvExport } from "@/hooks/useCsvExport";
import { Toast } from "@/components/Toast";
import ReadNotice from "@/components/ReadNotice";
import DtcList from "@/components/dtc/DtcList";
import DtcDetailPanel from "@/components/dtc/DtcDetailPanel";
import DtcClearConfirm from "@/components/dtc/DtcClearConfirm";
import Mode06 from "./Mode06";
import FreezeFrame from "./FreezeFrame";

const TABS = [
  { id: "dtc", labelKey: "dtc.title" },
  { id: "mode06", labelKey: "mode06.tabLabel" },
  { id: "freeze", labelKey: "freezeFrame.tabLabel" },
] as const;

const FILTERS = [
  { id: "all", labelKey: "dtc.filterAll", activeClass: "bg-obd-accent/20 text-obd-accent" },
  { id: "active", labelKey: "dtc.filterActive", activeClass: "bg-obd-danger/20 text-obd-danger" },
  { id: "pending", labelKey: "dtc.filterPending", activeClass: "bg-obd-warning/20 text-obd-warning" },
  { id: "permanent", labelKey: "dtc.filterPermanent", activeClass: "bg-obd-info/20 text-obd-info" },
] as const;

interface DTCProps {
  vehicle: Pick<
    ReturnType<typeof useVehicleData>,
    | "dtcs" | "dtcRead" | "dtcHistory"
    | "mode06Results" | "mode06Read" | "isLoadingMode06" | "loadMode06Results"
    | "freezeFrame" | "freezeFrameRead" | "isLoadingFreezeFrame" | "loadFreezeFrame"
  >;
  vehicleInfo: VehicleInfo | null;
  actions: ReturnType<typeof useDtcActions>;
}

export default function DTC({ vehicle, vehicleInfo, actions }: DTCProps) {
  const { t, i18n } = useTranslation();
  const { dtcs, dtcRead, dtcHistory } = vehicle;
  const [activeTab, setActiveTab] = useState<(typeof TABS)[number]["id"]>("dtc");
  const [selected, setSelected] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const { toast, showToast, dismissToast } = useToast();
  const exportCsv = useCsvExport(showToast);

  const { filteredDtcs, filteredHistory } = useMemo(() => {
    const query = searchQuery.toLowerCase();
    const matches = (dtc: DtcCode) =>
      dtc.code.toLowerCase().includes(query) || dtc.description.toLowerCase().includes(query);
    const current = new Set(dtcs.map((dtc) => dtc.code));
    return {
      filteredDtcs: dtcs.filter((dtc) => matches(dtc) && (statusFilter === "all" || dtc.status === statusFilter)),
      filteredHistory: dtcHistory
        .filter((entry) => (isUnknownVehicle(entry) || !current.has(entry.code)) && matches(entry))
        .sort((a, b) => b.seenAt - a.seenAt),
    };
  }, [dtcs, dtcHistory, searchQuery, statusFilter]);

  const selectedData = filteredDtcs.find((dtc) => dtc.code === selected)
    ?? filteredHistory.find((entry) => historyKey(entry) === selected)
    ?? null;

  const reads = {
    dtc: { run: actions.readAll, isBusy: actions.isReading, busyKey: "dtc.reading", labelKey: "dtc.readAll" },
    mode06: { run: vehicle.loadMode06Results, isBusy: vehicle.isLoadingMode06, busyKey: "mode06.scanning", labelKey: "mode06.scan" },
    freeze: { run: vehicle.loadFreezeFrame, isBusy: vehicle.isLoadingFreezeFrame, busyKey: "freezeFrame.loading", labelKey: "freezeFrame.load" },
  };
  const read = reads[activeTab];
  const isBusy = Object.values(reads).some((entry) => entry.isBusy) || actions.isClearing;

  const handleExport = () => exportCsv("bricarobd_dtc", [
    [t("dtc.csvCode"), t("dtc.csvDescription"), t("dtc.csvStatus"), t("dtc.csvSource"), t("dtc.csvSeen")],
    ...dtcs.map((dtc) => [dtc.code, dtc.description, t(`dtc.${dtc.status}`), dtc.source, t("dtc.csvCurrent")]),
    ...filteredHistory.map((entry) => [
      entry.code, entry.description,
      t(isUnknownVehicle(entry) ? "dtc.historyUnknownVehicle" : "dtc.history"), entry.source, new Date(entry.seenAt).toISOString(),
    ]),
  ]);

  const handleSearch = async (code: string, platform: SearchPlatform) => {
    try {
      await openUrl(dtcSearchUrl(platform, code, vehicleInfo, i18n.language));
    } catch (e) {
      showToast(`${t("common.error")}: ${String(e)}`, "error");
    }
  };

  return (
    <div className="flex min-h-full flex-col space-y-4 p-4 animate-slide-in md:h-full md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-obd-danger/20 bg-obd-danger/10">
            <AlertTriangle className="text-obd-danger" size={20} aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">{t("dtc.title")}</h2>
            <p className="text-xs text-obd-text-muted">
              {dtcRead.status === "done" ? t("dtc.codeCount", { count: dtcs.length }) : t("dtc.notRead")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => void read.run()}
            disabled={isBusy}
            className={cn("btn-accent flex items-center gap-1.5 text-xs", isBusy && "opacity-60")}
          >
            <RefreshCw size={14} className={cn(read.isBusy && "animate-spin")} aria-hidden="true" />
            {t(read.isBusy ? read.busyKey : read.labelKey)}
          </button>
          {activeTab === "dtc" && (
            <>
              <button
                onClick={() => setShowConfirm(true)}
                disabled={dtcs.length === 0 || isBusy}
                className={cn("btn-danger flex items-center gap-1.5 text-xs", (dtcs.length === 0 || isBusy) && "opacity-40")}
              >
                <Trash2 size={14} aria-hidden="true" />
                {t(actions.isClearing ? "dtc.clearing" : "dtc.clearAll")}
              </button>
              <button
                onClick={() => void handleExport()}
                disabled={dtcs.length + dtcHistory.length === 0}
                className="btn-ghost flex items-center gap-1.5 text-xs disabled:opacity-40"
              >
                <Download size={14} aria-hidden="true" />
                {t("dtc.export")}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex w-fit max-w-full flex-wrap gap-1 rounded-lg bg-obd-surface/30 p-1" role="tablist">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
              activeTab === tab.id ? "bg-obd-accent/20 text-obd-accent" : "text-obd-text-muted hover:text-obd-text",
            )}
          >
            {t(tab.labelKey)}
          </button>
        ))}
      </div>

      {activeTab === "mode06" && (
        <Mode06 results={vehicle.mode06Results} readState={vehicle.mode06Read} isLoading={vehicle.isLoadingMode06} />
      )}
      {activeTab === "freeze" && (
        <FreezeFrame data={vehicle.freezeFrame} readState={vehicle.freezeFrameRead} isLoading={vehicle.isLoadingFreezeFrame} />
      )}

      {activeTab === "dtc" && (
        <>
          <div className="space-y-3">
            <div className="relative max-w-sm">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-obd-text-muted" aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("dtc.search")}
                aria-label={t("dtc.search")}
                className="input-field w-full pl-9 text-xs"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {FILTERS.map((filter) => (
                <button
                  key={filter.id}
                  onClick={() => setStatusFilter(filter.id)}
                  aria-pressed={statusFilter === filter.id}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                    statusFilter === filter.id ? filter.activeClass : "text-obd-text-muted hover:bg-obd-surface/50 hover:text-obd-text",
                  )}
                >
                  {t(filter.labelKey)}
                </button>
              ))}
            </div>
          </div>

          {dtcRead.status === "failed" && <ReadNotice error={dtcRead.error} />}

          <div className="flex flex-1 flex-col gap-4 md:min-h-0 md:flex-row">
            <div className="glass-card flex min-h-48 flex-1 flex-col overflow-hidden">
              {filteredDtcs.length + filteredHistory.length > 0 ? (
                <DtcList dtcs={filteredDtcs} history={filteredHistory} selected={selected} onSelect={setSelected} />
              ) : (
                <EmptyList isRead={dtcRead.status === "done"} hasCodes={dtcs.length + dtcHistory.length > 0} t={t} />
              )}
            </div>
            <DtcDetailPanel selectedData={selectedData} t={t} onSearch={(code, platform) => void handleSearch(code, platform)} />
          </div>
        </>
      )}

      {showConfirm && (
        <DtcClearConfirm
          t={t}
          onConfirm={() => {
            setShowConfirm(false);
            void actions.clearAll();
          }}
          onCancel={() => setShowConfirm(false)}
        />
      )}
      {toast && <Toast message={toast.message} type={toast.type} onDismiss={dismissToast} />}
    </div>
  );
}

/** "No fault" is only said after the vehicle answered. */
function EmptyList({ isRead, hasCodes, t }: { isRead: boolean; hasCodes: boolean; t: (key: string) => string }) {
  const isClean = isRead && !hasCodes;
  const Icon = isClean ? CheckCircle2 : AlertTriangle;
  return (
    <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-obd-text-muted">
      <Icon size={48} strokeWidth={1} className={cn("mb-3", isClean ? "text-obd-success" : "opacity-40")} aria-hidden="true" />
      <p className="text-sm">{t(hasCodes ? "common.noResults" : isClean ? "dtc.noCode" : "dtc.notReadHint")}</p>
    </div>
  );
}
