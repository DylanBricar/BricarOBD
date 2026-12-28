import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useTranslation } from "react-i18next";
import ErrorBoundary from "@/components/ErrorBoundary";
import Sidebar from "@/components/layout/Sidebar";
import StatusBar from "@/components/layout/StatusBar";
import PageRouter from "@/components/layout/PageRouter";
import { endPreviousSession, useConnectionStore } from "@/stores/connection";
import DevConsole from "@/components/DevConsole";
import { useVehicleData } from "@/stores/vehicle";
import type { EcuInfo } from "@/stores/vehicle";
import { buildDemoEcus } from "@/stores/vehicleDemoData";
import { devInfo, devError } from "@/lib/devlog";
import { useThemeStore } from "@/stores/theme";
import { useToast } from "@/hooks/useToast";
import { useConnectionEffects } from "@/hooks/useConnectionEffects";
import { useAutoUpdate } from "@/hooks/useAutoUpdate";
import { useDtcActions } from "@/hooks/useDtcActions";
import { useRecording } from "@/hooks/useRecording";
import { useSessionRecorder } from "@/hooks/useSessionRecorder";
import { useSettingsSync } from "@/hooks/useSettingsSync";
import { Toast } from "@/components/Toast";
import UpdateBanner from "@/components/UpdateBanner";
import CatalogGate from "@/components/CatalogGate";

const PAGES = ["connection", "dashboard", "liveData", "dtc", "ecuInfo", "monitors", "history", "advanced"];

/** Current page. Follows the connection once, then leaves the choice to the user. */
function usePages(isConnected: boolean, isReady: boolean) {
  const [activePage, setActivePage] = useState("connection");
  const wasReadyRef = useRef(false);

  useEffect(() => {
    if (!isConnected) setActivePage("connection");
    else if (isReady && !wasReadyRef.current) setActivePage("dashboard");
    wasReadyRef.current = isReady;
  }, [isConnected, isReady]);

  const navigate = useCallback(
    (page: string) => {
      const isOpen = page === "connection" || isReady || (page === "advanced" && isConnected);
      if (isOpen) setActivePage(page);
    },
    [isConnected, isReady],
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // `code` stays the same when Alt changes the typed character, as on macOS.
      const page = e.altKey && !e.ctrlKey ? PAGES[Number(/^Digit(\d)$/.exec(e.code)?.[1]) - 1] : undefined;
      if (!page) return;
      e.preventDefault();
      navigate(page);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [navigate]);

  return { activePage, navigate };
}

function MainApp() {
  const { t, i18n } = useTranslation();
  const [isEcuScanning, setIsEcuScanning] = useState(false);
  const [showDevConsole, setShowDevConsole] = useState(false);
  const { toast, showToast, dismissToast } = useToast();
  const connection = useConnectionStore();
  const vehicle = useVehicleData();
  const { mode: themeMode } = useThemeStore();
  const autoUpdate = useAutoUpdate();
  const { scanPorts, setBaudRate, updateVehicle, status, vehicle: vehicleInfo } = connection;
  const {
    setDbStats, setEcus, setDtcs, failDtcRead, clearDemoDtcs, setMonitors, failMonitorsRead,
    startDemoPolling, startRealPolling, stopPolling, beginVehicle,
  } = vehicle;

  const vehicleActions = useMemo(
    () => ({
      startDemoPolling, startRealPolling, stopPolling, beginVehicle, setDtcs, failDtcRead, setMonitors, failMonitorsRead, setEcus,
    }),
    [startDemoPolling, startRealPolling, stopPolling, beginVehicle, setDtcs, failDtcRead, setMonitors, failMonitorsRead, setEcus],
  );

  const { discoveryProgress, isDiscoveryComplete, hasVinCache, setHasVinCache } =
    useConnectionEffects(status, vehicleInfo, vehicleActions, i18n.language, showToast, t);

  const vin = vehicleInfo?.vin ?? "";
  const isDemo = status === "demo";
  const isConnected = isDemo || status === "connected";
  const canNavigate = isDemo || (status === "connected" && vin !== "" && isDiscoveryComplete);
  const { activePage, navigate } = usePages(isConnected, canNavigate);

  useSettingsSync(i18n, connection.baudRate, setBaudRate, themeMode);
  useSessionRecorder(status, vehicleInfo, vehicle.dtcs, vehicle.dtcRead);
  const recording = useRecording(vehicle.pidData, isConnected, showToast);
  const dtcActions = useDtcActions({
    isDemo, vin, language: i18n.language, setDtcs, failDtcRead, clearDemoDtcs, showToast, t,
  });

  useEffect(() => {
    void endPreviousSession();
    void scanPorts();
  }, [scanPorts]);

  useEffect(() => {
    let cancelled = false;
    invoke<{ operations: number; profiles: number; ecus: number }>("get_database_stats")
      .then((stats) => {
        if (!cancelled) setDbStats(stats);
      })
      .catch((e) => devError("ui", `Database stats: ${String(e)}`));
    return () => {
      cancelled = true;
    };
  }, [setDbStats]);

  const handleClearCache = useCallback(async () => {
    try {
      await invoke("clear_vin_cache", { vin });
      setHasVinCache(false);
      showToast(t("connection.cacheCleared"));
    } catch (e) {
      showToast(String(e), "error");
    }
  }, [vin, setHasVinCache, showToast, t]);

  const handleToggleDevConsole = useCallback(async () => {
    try {
      const existing = await WebviewWindow.getByLabel("dev-console");
      if (existing) {
        await existing.setFocus();
        return;
      }
      const webview = new WebviewWindow("dev-console", {
        url: "#/devconsole",
        title: "BricarOBD — Dev Console",
        width: 1200,
        height: 600,
      });
      // Phones have a single window: show the console inside this one.
      await webview.once("tauri://error", () => setShowDevConsole((prev) => !prev));
    } catch {
      setShowDevConsole((prev) => !prev);
    }
  }, []);

  const handleEcuScan = useCallback(async () => {
    setIsEcuScanning(true);
    try {
      setEcus(isDemo
        ? buildDemoEcus(t)
        : await invoke<EcuInfo[]>("scan_ecus", { manufacturer: vehicleInfo?.make ?? "" }));
    } catch (e) {
      devInfo("ui", "ECU scan error: " + String(e));
      showToast(String(e), "error");
    } finally {
      setIsEcuScanning(false);
    }
  }, [isDemo, vehicleInfo?.make, setEcus, showToast, t]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-obd-bg">
      <Sidebar
        activePage={activePage}
        onNavigate={navigate}
        connectionStatus={status}
        canNavigate={canNavigate}
        discoveryProgress={discoveryProgress}
        hasVin={vin !== ""}
        onToggleDevConsole={handleToggleDevConsole}
        dtcCount={vehicle.dtcs.length}
      />
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden pt-14 md:pt-0">
        <UpdateBanner
          state={autoUpdate.state}
          onDownload={autoUpdate.downloadAndInstall}
          onDismiss={autoUpdate.dismiss}
        />
        <main className="flex-1 overflow-y-auto">
          <PageRouter
            activePage={activePage}
            connection={connection}
            vehicle={vehicle}
            recording={recording}
            discoveryProgress={discoveryProgress}
            isDiscoveryComplete={isDiscoveryComplete}
            hasVinCache={hasVinCache}
            onClearCache={handleClearCache}
            onVehicleUpdate={updateVehicle}
            dtcActions={dtcActions}
            isEcuScanning={isEcuScanning}
            onEcuScan={handleEcuScan}
          />
        </main>
        <StatusBar status={status} vehicle={vehicleInfo} isPolling={vehicle.isPolling} />
      </div>
      {toast && <Toast message={toast.message} type={toast.type} onDismiss={dismissToast} />}
      {showDevConsole && <DevConsole isStandalone={false} onClose={() => setShowDevConsole(false)} />}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CatalogGate>
        <MainApp />
      </CatalogGate>
    </ErrorBoundary>
  );
}
