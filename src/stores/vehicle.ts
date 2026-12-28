import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { devInfo, devDebug } from "@/lib/devlog";
import { mergePidValues } from "@/lib/pidSamples";
import { refreshConnectionStatus } from "./connection";
import { loadDtcHistory, recordDtcs } from "./dtcHistory";
import { useDiagnosticReads } from "./diagnosticReads";
import type { PidValue, DtcCode, DtcHistoryEntry, EcuInfo, ReadState } from "./vehicleTypes";
import { buildDemoDtcs, buildDemoEcus, buildDemoHistory, demoMonitors } from "./vehicleDemoData";

export type {
  PidValue, PidSample, DtcCode, DtcHistoryEntry, EcuInfo, MonitorStatus, Mode06Result, FreezeFrameData, ReadState,
} from "./vehicleTypes";

interface DbStats {
  operations: number;
  profiles: number;
  ecus: number;
}

const DEMO_INTERVAL_MS = 500;
const REAL_INTERVAL_MS = 1000;
const UNREAD: ReadState = { status: "unread" };

/** Polls one source at a time; results of an older poll are ignored. */
function usePidPolling() {
  const [pidData, setPidData] = useState<Map<number, PidValue>>(new Map());
  const [isPolling, setIsPolling] = useState(false);
  const [refreshRate, setRefreshRate] = useState(REAL_INTERVAL_MS);
  const timerRef = useRef<number | null>(null);
  const generationRef = useRef(0);
  const manufacturerRef = useRef<string | null>(null);

  const pausePolling = useCallback(() => {
    generationRef.current += 1;
    if (timerRef.current !== null) clearInterval(timerRef.current);
    timerRef.current = null;
    setIsPolling(false);
  }, []);

  const poll = useCallback((intervalMs: number) => {
    pausePolling();
    const generation = generationRef.current;
    const manufacturer = manufacturerRef.current;
    const isDemo = manufacturer === null;
    let inProgress = false;

    const pollOnce = async () => {
      if (inProgress) return;
      inProgress = true;
      let values: PidValue[] = [];
      try {
        values = manufacturer
          ? await invoke<PidValue[]>("get_pid_data_extended", { manufacturer })
          : await invoke<PidValue[]>("get_pid_data");
      } catch (e) {
        devDebug("ui", `Poll error: ${String(e)}`);
      } finally {
        inProgress = false;
      }
      if (generationRef.current !== generation) return;
      setPidData((previous) => mergePidValues(previous, values, Date.now()));
      // An empty answer can also mean a busy bus: ask the backend before concluding.
      if (values.length === 0 && !isDemo) await refreshConnectionStatus();
    };

    setRefreshRate(intervalMs);
    setIsPolling(true);
    void pollOnce();
    timerRef.current = window.setInterval(() => void pollOnce(), intervalMs);
  }, [pausePolling]);

  const startPolling = useCallback((manufacturer: string | null, intervalMs: number) => {
    devInfo("ui", `Polling every ${intervalMs} ms`);
    manufacturerRef.current = manufacturer;
    poll(intervalMs);
  }, [poll]);

  const resumePolling = useCallback(() => poll(refreshRate), [poll, refreshRate]);

  const changeRefreshRate = useCallback((intervalMs: number) => {
    if (isPolling) poll(intervalMs);
    else setRefreshRate(intervalMs);
  }, [isPolling, poll]);

  const clearPidData = useCallback(() => setPidData(new Map()), []);

  useEffect(() => () => {
    generationRef.current += 1;
    if (timerRef.current !== null) clearInterval(timerRef.current);
  }, []);

  return {
    pidData, isPolling, refreshRate, pausePolling, startPolling, resumePolling, changeRefreshRate, clearPidData,
  };
}

export function useVehicleData() {
  const { t, i18n } = useTranslation();
  const {
    pidData, isPolling, refreshRate, pausePolling, startPolling, resumePolling, changeRefreshRate, clearPidData,
  } = usePidPolling();
  const reads = useDiagnosticReads(i18n.language);
  const { setMonitors, resetReads } = reads;
  const [dtcs, setDtcList] = useState<DtcCode[]>([]);
  const [dtcRead, setDtcRead] = useState<ReadState>(UNREAD);
  const [dtcHistory, setDtcHistory] = useState<DtcHistoryEntry[]>([]);
  const [ecus, setEcus] = useState<EcuInfo[]>([]);
  const [dbStats, setDbStats] = useState<DbStats | null>(null);
  const [isDemo, setIsDemo] = useState(false);
  const tRef = useRef(t);

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const setDtcs = useCallback((codes: DtcCode[], vin: string) => {
    devInfo("ui", `DTCs read: ${codes.length}`);
    setDtcList(codes);
    setDtcRead({ status: "done" });
    if (vin) setDtcHistory(recordDtcs(codes, vin, Date.now()));
  }, []);

  const failDtcRead = useCallback((error: string) => {
    setDtcRead({ status: "failed", error });
    void refreshConnectionStatus();
  }, []);

  const demoClearedRef = useRef(false);
  const clearDemoDtcs = useCallback(() => {
    demoClearedRef.current = true;
    setDtcList([]);
  }, []);

  const stopPolling = useCallback(() => {
    devInfo("ui", "Polling stopped, vehicle data cleared");
    pausePolling();
    setIsDemo(false);
    clearPidData();
    setDtcList([]);
    setDtcRead(UNREAD);
    setDtcHistory([]);
    setEcus([]);
    resetReads();
  }, [pausePolling, clearPidData, resetReads]);

  const beginVehicle = useCallback((vin: string) => {
    stopPolling();
    setDtcHistory(loadDtcHistory(vin));
  }, [stopPolling]);

  const startDemoPolling = useCallback((intervalMs: number = DEMO_INTERVAL_MS) => {
    stopPolling();
    demoClearedRef.current = false;
    setIsDemo(true);
    setDtcRead({ status: "done" });
    setMonitors(demoMonitors);
    startPolling(null, intervalMs);
  }, [stopPolling, setMonitors, startPolling]);

  const startRealPolling = useCallback((intervalMs: number = REAL_INTERVAL_MS, manufacturer: string = "") => {
    invoke("reset_pid_blacklist").catch((e) => devDebug("ui", `Reset failed: ${String(e)}`));
    startPolling(manufacturer, intervalMs);
  }, [startPolling]);

  // Demo texts come from this side, so they follow the language.
  useEffect(() => {
    if (!isDemo) return;
    if (!demoClearedRef.current) setDtcList(buildDemoDtcs(tRef.current));
    setDtcHistory(buildDemoHistory(tRef.current, Date.now()));
    setEcus(buildDemoEcus(tRef.current));
  }, [isDemo, i18n.language]);

  return useMemo(() => ({
    ...reads,
    pidData, isPolling, refreshRate, dtcs, dtcRead, dtcHistory, ecus, dbStats,
    pausePolling, resumePolling, changeRefreshRate, stopPolling, beginVehicle, startDemoPolling, startRealPolling,
    setDtcs, failDtcRead, clearDemoDtcs, setEcus, setDbStats,
  }), [
    reads, pidData, isPolling, refreshRate, dtcs, dtcRead, dtcHistory, ecus, dbStats,
    pausePolling, resumePolling, changeRefreshRate, stopPolling, beginVehicle, startDemoPolling, startRealPolling,
    setDtcs, failDtcRead, clearDemoDtcs,
  ]);
}
