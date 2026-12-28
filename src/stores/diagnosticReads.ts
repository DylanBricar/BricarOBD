import { useCallback, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { devInfo } from "@/lib/devlog";
import { refreshConnectionStatus } from "./connection";
import type { FreezeFrameData, Mode06Result, MonitorStatus, ReadState } from "./vehicleTypes";

const UNREAD: ReadState = { status: "unread" };

/** A list read on demand. A failure keeps the previous list and says so. */
function useVehicleRead<T>(command: string, language: string) {
  const [items, setItemList] = useState<T[]>([]);
  const [state, setState] = useState<ReadState>(UNREAD);
  const [isLoading, setIsLoading] = useState(false);
  const loadingRef = useRef(false);
  const sessionRef = useRef(0);

  const setItems = useCallback((next: T[]) => {
    setItemList(next);
    setState({ status: "done" });
  }, []);

  const fail = useCallback((error: string) => setState({ status: "failed", error }), []);

  const load = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setIsLoading(true);
    const session = sessionRef.current;
    try {
      const next = await invoke<T[]>(command, { lang: language });
      if (sessionRef.current === session) setItems(next);
    } catch (e) {
      devInfo("ui", `${command} failed: ${String(e)}`);
      if (sessionRef.current === session) fail(String(e));
      void refreshConnectionStatus();
    } finally {
      loadingRef.current = false;
      setIsLoading(false);
    }
  }, [command, language, setItems, fail]);

  const reset = useCallback(() => {
    sessionRef.current += 1;
    setItemList([]);
    setState(UNREAD);
  }, []);

  return { items, state, isLoading, load, setItems, fail, reset };
}

export function useDiagnosticReads(language: string) {
  const monitors = useVehicleRead<MonitorStatus>("get_monitors", language);
  const mode06 = useVehicleRead<Mode06Result>("get_mode06_results", language);
  const freezeFrame = useVehicleRead<FreezeFrameData>("get_freeze_frame", language);
  const { reset: resetMonitors } = monitors;
  const { reset: resetMode06 } = mode06;
  const { reset: resetFreezeFrame } = freezeFrame;

  const resetReads = useCallback(() => {
    resetMonitors();
    resetMode06();
    resetFreezeFrame();
  }, [resetMonitors, resetMode06, resetFreezeFrame]);

  return useMemo(() => ({
    monitors: monitors.items,
    monitorsRead: monitors.state,
    setMonitors: monitors.setItems,
    failMonitorsRead: monitors.fail,
    loadMonitors: monitors.load,
    mode06Results: mode06.items,
    mode06Read: mode06.state,
    isLoadingMode06: mode06.isLoading,
    loadMode06Results: mode06.load,
    freezeFrame: freezeFrame.items,
    freezeFrameRead: freezeFrame.state,
    isLoadingFreezeFrame: freezeFrame.isLoading,
    loadFreezeFrame: freezeFrame.load,
    resetReads,
  }), [
    monitors.items, monitors.state, monitors.setItems, monitors.fail, monitors.load,
    mode06.items, mode06.state, mode06.isLoading, mode06.load,
    freezeFrame.items, freezeFrame.state, freezeFrame.isLoading, freezeFrame.load,
    resetReads,
  ]);
}
