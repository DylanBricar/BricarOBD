import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Activity } from "lucide-react";
import type { PidValue } from "@/stores/vehicle";
import type { Recording } from "@/hooks/useRecording";
import { useCsvExport } from "@/hooks/useCsvExport";
import { usePidSelection } from "@/hooks/usePidSelection";
import { useToast } from "@/hooks/useToast";
import { Toast } from "@/components/Toast";
import { useUnitSystem } from "@/lib/units";
import { csvHeader, pidRow } from "@/lib/livedata";
import LiveDataToolbar from "@/components/livedata/LiveDataToolbar";
import PidSelectorPanel from "@/components/livedata/PidSelectorPanel";
import PidTable, { type PidSort } from "@/components/livedata/PidTable";
import PidDetail from "@/components/livedata/PidDetail";

interface LiveDataProps {
  pidData: Map<number, PidValue>;
  isPolling: boolean;
  refreshRate: number;
  recording: Recording;
  onStartPolling: () => void;
  onPausePolling: () => void;
  onChangeRefreshRate: (intervalMs: number) => void;
}

export default function LiveData(props: LiveDataProps) {
  const { pidData, isPolling, recording } = props;
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [selectedPid, setSelectedPid] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<PidSort>("name");
  const [showPidSelector, setShowPidSelector] = useState(false);
  const { system: unitSystem } = useUnitSystem();
  const { toast, showToast, dismissToast } = useToast();
  const exportCsv = useCsvExport(showToast);
  const pidsByName = useMemo(
    () => Array.from(pidData.values()).sort((a, b) => a.name.localeCompare(b.name)),
    [pidData],
  );
  const available = useMemo(() => Array.from(pidData.keys()), [pidData]);
  const { selected, isAll, select } = usePidSelection(available);
  const { setRecordedPids } = recording;

  useEffect(() => {
    setRecordedPids(isAll ? null : selected);
  }, [isAll, selected, setRecordedPids]);

  const visiblePids = useMemo(() => {
    const query = search.toLowerCase();
    const pids = pidsByName.filter((pid) => selected.has(pid.pid) && pid.name.toLowerCase().includes(query));
    return sortBy === "value" ? pids.sort((a, b) => b.value - a.value) : pids;
  }, [pidsByName, selected, search, sortBy]);

  const emptyText = pidData.size > 0
    ? t("common.noResults")
    : t(isPolling ? "liveData.waiting" : "liveData.noDataYet");
  const detail = selectedPid === null ? undefined : pidData.get(selectedPid);

  return (
    <div className="flex min-h-full flex-col space-y-4 p-4 animate-slide-in md:h-full md:p-6">
      <div className="flex flex-col items-start justify-between gap-3 lg:flex-row lg:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-obd-accent/20 bg-obd-accent/10">
            <Activity className="text-obd-accent" size={20} aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">{t("liveData.title")}</h2>
            <p className="text-xs text-obd-text-muted">
              {t("liveData.parameterCount", { count: visiblePids.length })}
              {!isPolling && ` · ${t("liveData.paused")}`}
            </p>
          </div>
        </div>
        <LiveDataToolbar
          search={search}
          onSearchChange={setSearch}
          showPidSelector={showPidSelector}
          onTogglePidSelector={() => setShowPidSelector((shown) => !shown)}
          selectedPidsCount={selected.size}
          totalPidsCount={pidData.size}
          refreshRate={props.refreshRate}
          onRefreshRateChange={props.onChangeRefreshRate}
          isActive={isPolling}
          onTogglePolling={isPolling ? props.onPausePolling : props.onStartPolling}
          isRecording={recording.isRecording}
          recordingDuration={recording.duration}
          onStartRecording={recording.start}
          onStopRecording={recording.stop}
          pidDataSize={pidData.size}
          onExportCSV={() => void exportCsv("bricarobd_snapshot", [csvHeader(t), ...pidsByName.map(pidRow)])}
          t={t}
        />
      </div>

      {showPidSelector && pidData.size > 0 && (
        <PidSelectorPanel
          pidData={pidData}
          selectedPids={selected}
          onSelectedPidsChange={select}
          sortedPidValues={pidsByName}
          t={t}
        />
      )}

      <div className="flex flex-1 flex-col-reverse gap-4 md:min-h-0 md:flex-row">
        <PidTable
          pids={visiblePids}
          unitSystem={unitSystem}
          sortBy={sortBy}
          onSort={setSortBy}
          selectedPid={selectedPid}
          onSelect={setSelectedPid}
          emptyText={emptyText}
        />
        {detail && <PidDetail pid={detail} unitSystem={unitSystem} />}
      </div>
      {toast && <Toast message={toast.message} type={toast.type} onDismiss={dismissToast} />}
    </div>
  );
}
