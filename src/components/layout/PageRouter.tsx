import { Suspense, lazy } from "react";
import { useTranslation } from "react-i18next";
import ErrorBoundary from "@/components/ErrorBoundary";
import type { useDtcActions } from "@/hooks/useDtcActions";
import type { Recording } from "@/hooks/useRecording";
import type { useVehicleData } from "@/stores/vehicle";
import type { useConnectionStore, VehicleInfo } from "@/stores/connection";

const Connection = lazy(() => import("@/pages/Connection"));
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const LiveData = lazy(() => import("@/pages/LiveData"));
const DTC = lazy(() => import("@/pages/DTC"));
const ECUInfo = lazy(() => import("@/pages/ECUInfo"));
const Monitors = lazy(() => import("@/pages/Monitors"));
const History = lazy(() => import("@/pages/History"));
const Advanced = lazy(() => import("@/pages/Advanced"));

function LoadingFallback() {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-center h-full">
      <div className="text-center">
        <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-obd-border border-t-obd-accent"></div>
        <p className="mt-4 text-obd-text-muted">{t("common.loading")}</p>
      </div>
    </div>
  );
}

interface PageRouterProps {
  activePage: string;
  connection: ReturnType<typeof useConnectionStore>;
  vehicle: ReturnType<typeof useVehicleData>;
  recording: Recording;
  dtcActions: ReturnType<typeof useDtcActions>;
  discoveryProgress: number;
  isDiscoveryComplete: boolean;
  hasVinCache: boolean;
  onClearCache: () => Promise<void>;
  onVehicleUpdate: (info: VehicleInfo) => void;
  isEcuScanning: boolean;
  onEcuScan: () => Promise<void>;
}

function Page(props: PageRouterProps) {
  const { connection, vehicle, dtcActions } = props;
  switch (props.activePage) {
    case "connection":
      return (
        <Connection
          connection={connection}
          discoveryProgress={props.discoveryProgress}
          isDiscoveryComplete={props.isDiscoveryComplete}
          hasVinCache={props.hasVinCache}
          onClearCache={props.onClearCache}
          onVehicleUpdate={props.onVehicleUpdate}
        />
      );
    case "dashboard":
      return <Dashboard pidData={vehicle.pidData} />;
    case "liveData":
      return (
        <LiveData
          pidData={vehicle.pidData}
          isPolling={vehicle.isPolling}
          refreshRate={vehicle.refreshRate}
          recording={props.recording}
          onStartPolling={vehicle.resumePolling}
          onPausePolling={vehicle.pausePolling}
          onChangeRefreshRate={vehicle.changeRefreshRate}
        />
      );
    case "dtc":
      return <DTC vehicle={vehicle} vehicleInfo={connection.vehicle} actions={dtcActions} />;
    case "ecuInfo":
      return <ECUInfo ecus={vehicle.ecus} isScanning={props.isEcuScanning} onScan={props.onEcuScan} />;
    case "monitors":
      return (
        <Monitors monitors={vehicle.monitors} readState={vehicle.monitorsRead} onRefresh={vehicle.loadMonitors} />
      );
    case "history":
      return <History />;
    case "advanced":
      return <Advanced />;
    default:
      return null;
  }
}

export default function PageRouter(props: PageRouterProps) {
  // The key resets the error boundary when the user leaves a broken page.
  return (
    <ErrorBoundary key={props.activePage}>
      <Suspense fallback={<LoadingFallback />}>
        <Page {...props} />
      </Suspense>
    </ErrorBoundary>
  );
}
