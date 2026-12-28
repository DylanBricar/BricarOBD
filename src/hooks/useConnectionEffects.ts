import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { devError, devInfo } from "@/lib/devlog";
import type { ConnectionStatus, VehicleInfo } from "@/stores/connection";
import type { DtcCode, EcuInfo, MonitorStatus } from "@/stores/vehicle";

export interface VehicleActions {
  startDemoPolling: () => void;
  startRealPolling: (intervalMs?: number, manufacturer?: string) => void;
  stopPolling: () => void;
  beginVehicle: (vin: string) => void;
  setDtcs: (dtcs: DtcCode[], vin: string) => void;
  failDtcRead: (error: string) => void;
  setMonitors: (monitors: MonitorStatus[]) => void;
  failMonitorsRead: (error: string) => void;
  setEcus: (ecus: EcuInfo[]) => void;
}

interface DiscoveryResult {
  standardPids: number;
  manufacturerDids: number;
  fromCache?: boolean;
  complete?: boolean;
  error?: string;
}

const POLL_INTERVAL_MS = 1000;
const DISCOVERY_RETRY_MS = 5_000;
/** Share of the analysis that is over after each step. */
const PROGRESS = { started: 5, dtcs: 25, ecus: 60, monitors: 70, partial: 90, complete: 100 };

/** Reads a new vehicle once, then starts the live values. */
export function useConnectionEffects(
  status: ConnectionStatus,
  vehicle: VehicleInfo | null,
  vehicleActions: VehicleActions,
  language: string,
  showToast: (message: string) => void,
  t: (key: string) => string,
) {
  const [discoveryProgress, setDiscoveryProgress] = useState(0);
  const [isDiscoveryComplete, setIsDiscoveryComplete] = useState(false);
  const [hasVinCache, setHasVinCache] = useState(false);
  const tRef = useRef(t);
  const langRef = useRef(language);
  const make = vehicle?.make ?? "";
  const vin = vehicle?.vin ?? "";

  useEffect(() => {
    tRef.current = t;
    langRef.current = language;
  }, [t, language]);

  useEffect(() => {
    let cancelled = false;
    let retryTimer: number | undefined;
    devInfo("ui", "Connection: " + status);

    /** One failed read must not prevent the next ones. */
    const read = async <T>(command: string, args: Record<string, unknown>, onDone: (value: T) => void, onError?: (error: string) => void) => {
      if (cancelled) return;
      try {
        const value = await invoke<T>(command, args);
        if (!cancelled) onDone(value);
      } catch (e) {
        if (cancelled) return;
        devError("ui", `${command} failed: ${String(e)}`);
        onError?.(String(e));
      }
    };

    const readBaseline = async () => {
      await read<DtcCode[]>("read_all_dtcs", { lang: langRef.current },
        (codes) => vehicleActions.setDtcs(codes, vin), vehicleActions.failDtcRead);
      if (!cancelled) setDiscoveryProgress(PROGRESS.dtcs);
      await read<EcuInfo[]>("scan_ecus", { manufacturer: make }, vehicleActions.setEcus);
      if (!cancelled) setDiscoveryProgress(PROGRESS.ecus);
      await read<MonitorStatus[]>("get_monitors", {}, vehicleActions.setMonitors, vehicleActions.failMonitorsRead);
      if (!cancelled) setDiscoveryProgress(PROGRESS.monitors);
    };

    const discover = async () => {
      let complete = false;
      await read<DiscoveryResult>("discover_vehicle_params", { manufacturer: make, vin }, (result) => {
        devInfo("ui", `Discovery: ${result.standardPids} PIDs + ${result.manufacturerDids} DIDs`);
        complete = result.complete !== false;
        setHasVinCache(Boolean(result.fromCache || complete));
      });
      if (cancelled) return;
      setDiscoveryProgress(complete ? PROGRESS.complete : PROGRESS.partial);
      setIsDiscoveryComplete(complete);
      if (complete) showToast(tRef.current("connection.analysisComplete"));
      else retryTimer = window.setTimeout(() => void discover(), DISCOVERY_RETRY_MS);
      vehicleActions.startRealPolling(POLL_INTERVAL_MS, make);
    };

    if (status === "demo") {
      setIsDiscoveryComplete(true);
      void read("discover_vehicle_params", { manufacturer: "Peugeot", vin: "" }, () => {});
      vehicleActions.startDemoPolling();
    } else if (status === "connected") {
      setIsDiscoveryComplete(false);
      setDiscoveryProgress(PROGRESS.started);
      vehicleActions.beginVehicle(vin);
      void readBaseline().then(() => {
        if (!cancelled) return discover();
      });
    } else {
      vehicleActions.stopPolling();
      setIsDiscoveryComplete(false);
      setDiscoveryProgress(0);
      setHasVinCache(false);
    }

    return () => {
      cancelled = true;
      window.clearTimeout(retryTimer);
    };
  }, [status, make, vin, vehicleActions, showToast]);

  return { discoveryProgress, isDiscoveryComplete, hasVinCache, setHasVinCache };
}
