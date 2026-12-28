import { useMemo, useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Wifi, WifiOff, Radio, Gauge } from "lucide-react";
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import type { ConnectionStatus, VehicleInfo } from "@/stores/connection";
import { cn } from "@/lib/utils";

interface StatusBarProps {
  status: ConnectionStatus;
  vehicle: VehicleInfo | null;
  isPolling?: boolean;
}

export default function StatusBar({ status, vehicle, isPolling }: StatusBarProps) {
  const { t } = useTranslation();
  const [version, setVersion] = useState("");
  const [milStatus, setMilStatus] = useState<{ milOn: boolean; dtcCount: number } | null>(null);

  useEffect(() => {
    let mounted = true;
    getVersion().then(v => { if (mounted) setVersion(v); }).catch(() => {});
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (status !== "connected" && status !== "demo") {
      setMilStatus(null);
      return;
    }
    let cancelled = false;
    const fetchMil = () => {
      invoke<{ milOn: boolean; dtcCount: number }>("get_mil_status")
        .then((mil) => { if (!cancelled) setMilStatus(mil); })
        .catch(() => { if (!cancelled) setMilStatus(null); });
    };
    fetchMil();
    const id = setInterval(fetchMil, 10000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [status]);

  const statusConfig = useMemo(() => ({
    connected: {
      icon: Wifi,
      label: t("status.connected"),
      dotClass: "status-dot-connected",
      textClass: "text-obd-success",
    },
    demo: {
      icon: Radio,
      label: t("status.demo"),
      dotClass: "status-dot-connected",
      textClass: "text-obd-warning",
    },
    connecting: {
      icon: Gauge,
      label: t("status.connecting"),
      dotClass: "status-dot bg-obd-warning animate-pulse",
      textClass: "text-obd-warning",
    },
    disconnected: {
      icon: WifiOff,
      label: t("status.disconnected"),
      dotClass: "status-dot-disconnected",
      textClass: "text-obd-text-muted",
    },
    error: {
      icon: WifiOff,
      label: t("status.error"),
      dotClass: "status-dot-disconnected",
      textClass: "text-obd-danger",
    },
  }), [t]);

  const config = statusConfig[status];
  const Icon = config.icon;

  return (
    <footer className="h-8 flex items-center overflow-hidden whitespace-nowrap px-4 border-t border-obd-border/30 bg-obd-surface/50 backdrop-blur-sm text-xs select-none">
      {/* Connection status */}
      <div className="flex items-center gap-2">
        <div className={config.dotClass} />
        <span className={cn("font-medium", config.textClass)}>
          {config.label}
        </span>
      </div>

      {/* Protocol */}
      {vehicle && (
        <>
          <div className="mx-3 hidden h-3 w-px bg-obd-border/50 md:block" />
          <div className="hidden items-center gap-1.5 text-obd-text-muted md:flex">
            <Icon size={12} />
            <span>{vehicle.protocol}</span>
          </div>

          <div className="mx-3 h-3 w-px bg-obd-border/50" />
          <span className="text-obd-text-muted">
            {vehicle.make} {vehicle.model}
          </span>

          {vehicle.elmVersion && (
            <>
              <div className="mx-3 h-3 w-px bg-obd-border/50" />
              <span className="hidden text-obd-text-muted lg:inline">{vehicle.elmVersion}</span>
            </>
          )}
        </>
      )}

      {milStatus?.milOn && (
        <div role="status" aria-live="polite" className="contents">
          <div className="mx-3 h-3 w-px bg-obd-border/50" />
          <div className="flex items-center gap-1.5 text-obd-danger">
            <div className="w-2 h-2 rounded-full bg-obd-danger animate-pulse" />
            <span className="font-medium">{t("status.mil")}</span>
            {milStatus.dtcCount > 0 && (
              <span className="text-obd-text-muted">({milStatus.dtcCount})</span>
            )}
          </div>
        </div>
      )}

      {/* Spacer */}
      <div className="flex-1" />

      {/* Polling indicator */}
      {isPolling && (
        <div className="mr-3 hidden lg:flex items-center gap-1.5 text-xs text-obd-success">
          <div className="w-2 h-2 rounded-full bg-obd-success animate-pulse" />
          {t("nav.polling")}
        </div>
      )}

      {/* Right side */}
      <span className="hidden text-obd-text-muted lg:inline">
        BricarOBD {version && `v${version}`}
      </span>
    </footer>
  );
}
