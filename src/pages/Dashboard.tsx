import { useTranslation } from "react-i18next";
import { LayoutDashboard, Circle, Thermometer, Gauge, Fuel, Battery, Wind, Zap, Settings } from "lucide-react";
import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useToast } from "@/hooks/useToast";
import { Toast } from "@/components/Toast";
import Dialog from "@/components/Dialog";
import CircularGauge from "@/components/gauges/CircularGauge";
import LiveChart from "@/components/charts/LiveChart";
import type { PidValue } from "@/stores/vehicle";
import { PID, pidDisplay } from "@/lib/livedata";
import { samplesWithin } from "@/lib/pidSamples";
import { convertValue, decimalsFor, useUnitSystem, type UnitSystem } from "@/lib/units";

interface DashboardProps {
  pidData: Map<number, PidValue>;
}

const pidIconMap: Record<number, React.ReactNode> = {
  [PID.ENGINE_LOAD]: <Gauge size={16} />,
  [PID.COOLANT_TEMP]: <Thermometer size={16} />,
  [PID.RPM]: <Zap size={16} />,
  [PID.SPEED]: <Wind size={16} />,
  [PID.INTAKE_AIR_TEMP]: <Thermometer size={16} />,
  [PID.MAF_RATE]: <Wind size={16} />,
  [PID.FUEL_LEVEL]: <Fuel size={16} />,
  [PID.CONTROL_MODULE_VOLTAGE]: <Battery size={16} />,
};

const pidColorMap: Record<number, string> = {
  [PID.ENGINE_LOAD]: "text-obd-warning",
  [PID.COOLANT_TEMP]: "text-obd-info",
  [PID.RPM]: "text-obd-accent",
  [PID.SPEED]: "text-obd-accent",
  [PID.INTAKE_AIR_TEMP]: "text-obd-info",
  [PID.MAF_RATE]: "text-obd-warning",
  [PID.FUEL_LEVEL]: "text-obd-accent",
  [PID.CONTROL_MODULE_VOLTAGE]: "text-obd-success",
};

const DEFAULT_GAUGES: number[] = [];

const chartColors: Record<number, string> = {
  [PID.RPM]: "var(--obd-chart-cyan)",
  [PID.SPEED]: "var(--obd-chart-cyan-light)",
  [PID.COOLANT_TEMP]: "var(--obd-chart-amber)",
  [PID.ENGINE_LOAD]: "var(--obd-chart-green)",
};

const MAX_GAUGES = 6;
const MAX_CHARTS = 4;
const CHART_DURATION_MS = 60_000;

function PidGauge({ pid, unitSystem }: { pid: PidValue; unitSystem: UnitSystem }) {
  const { t } = useTranslation();
  const { labelKey, scaleMin, scaleMax, warning, danger } = pidDisplay(pid);
  const convert = (value: number) => convertValue(value, pid.unit, unitSystem);
  const shown = convert(pid.value);
  return (
    <div className="glass-card flex items-center justify-center p-4">
      <CircularGauge
        value={shown.value}
        min={convert(scaleMin).value}
        max={convert(scaleMax).value}
        label={labelKey ? t(labelKey) : pid.name}
        unit={shown.unit}
        decimals={decimalsFor(shown.unit)}
        size={150}
        warningThreshold={warning === undefined ? undefined : convert(warning).value}
        dangerThreshold={danger === undefined ? undefined : convert(danger).value}
      />
    </div>
  );
}

function PidChart({ pid, unitSystem }: { pid: PidValue; unitSystem: UnitSystem }) {
  const { t } = useTranslation();
  const { labelKey } = pidDisplay(pid);
  const { unit } = convertValue(pid.value, pid.unit, unitSystem);
  return (
    <LiveChart
      data={samplesWithin(pid.samples ?? [], CHART_DURATION_MS).map((sample) => convertValue(sample.value, pid.unit, unitSystem).value)}
      label={labelKey ? t(labelKey) : pid.name}
      unit={unit}
      decimals={decimalsFor(unit)}
      color={chartColors[pid.pid]}
      height={100}
    />
  );
}

export default function Dashboard({ pidData }: DashboardProps) {
  const { t } = useTranslation();
  const [hasUserConfig] = useState(() => {
    try {
      return localStorage.getItem("bricarobd_dashboard_gauges") !== null;
    } catch { return false; }
  });
  const [selectedGauges, setSelectedGauges] = useState<number[]>(() => {
    try {
      const s = localStorage.getItem("bricarobd_dashboard_gauges");
      const saved: unknown = s ? JSON.parse(s) : null;
      if (Array.isArray(saved)) return saved.filter((pid) => typeof pid === "number").slice(0, MAX_GAUGES);
    } catch {
      // An unreadable choice falls back to the default gauges.
    }
    return DEFAULT_GAUGES;
  });
  const [showConfig, setShowConfig] = useState(false);
  const { system: unitSystem } = useUnitSystem();
  const { toast, showToast, dismissToast } = useToast();
  const alertedRef = useRef<Set<number>>(new Set());

  // Auto-select top PIDs when no user config exists (only once)
  const autoSelectedRef = useRef(false);
  useEffect(() => {
    if (!hasUserConfig && pidData.size > 0 && !autoSelectedRef.current) {
      const preferred = [PID.RPM, PID.SPEED, PID.COOLANT_TEMP, PID.ENGINE_LOAD];
      const available = preferred.filter((p) => pidData.has(p));
      if (available.length > 0) {
        autoSelectedRef.current = true;
        setSelectedGauges(available);
      }
    }
  }, [hasUserConfig, pidData]);

  // Sensor threshold alerts
  useEffect(() => {
    const coolant = pidData.get(PID.COOLANT_TEMP);
    const battery = pidData.get(PID.CONTROL_MODULE_VOLTAGE);

    if (coolant && coolant.value > 110 && !alertedRef.current.has(PID.COOLANT_TEMP)) {
      alertedRef.current.add(PID.COOLANT_TEMP);
      showToast(t("dashboard.alertCoolant"), "error");
    } else if (coolant && coolant.value <= 105) {
      alertedRef.current.delete(PID.COOLANT_TEMP);
    }

    if (battery && battery.value < 11 && battery.value > 0 && !alertedRef.current.has(PID.CONTROL_MODULE_VOLTAGE)) {
      alertedRef.current.add(PID.CONTROL_MODULE_VOLTAGE);
      showToast(t("dashboard.alertBattery"), "error");
    } else if (battery && battery.value >= 11.5) {
      alertedRef.current.delete(PID.CONTROL_MODULE_VOLTAGE);
    }
  }, [pidData, showToast, t]);

  const toggleGauge = useCallback((pidCode: number) => {
    setSelectedGauges((prev) => {
      const updated = prev.includes(pidCode)
        ? prev.filter((p) => p !== pidCode)
        : [...prev, pidCode].slice(0, MAX_GAUGES);
      localStorage.setItem("bricarobd_dashboard_gauges", JSON.stringify(updated));
      return updated;
    });
  }, []);

  const gauges = useMemo(
    () => selectedGauges.map((pid) => pidData.get(pid)).filter((pid) => pid !== undefined),
    [selectedGauges, pidData],
  );

  const otherPids = useMemo(() => {
    const set = new Set(selectedGauges);
    return Array.from(pidData.keys()).filter((k) => !set.has(k));
  }, [selectedGauges, pidData]);

  if (pidData.size === 0) {
    return (
      <div className="p-4 md:p-6 animate-slide-in">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-obd-accent/10 border border-obd-accent/20 flex items-center justify-center">
            <LayoutDashboard className="text-obd-accent" size={20} />
          </div>
          <div>
            <h2 className="text-lg font-semibold">{t("dashboard.title")}</h2>
            <p className="text-xs text-obd-text-muted">{t("dashboard.engineData")}</p>
          </div>
        </div>
        <div className="glass-card p-8 flex flex-col items-center justify-center gap-3">
          <Circle size={32} className="text-obd-text-muted" />
          <p className="text-obd-text-muted">{t("dashboard.noData")}</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="p-4 md:p-6 space-y-6 animate-slide-in">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-obd-accent/10 border border-obd-accent/20 flex items-center justify-center">
              <LayoutDashboard className="text-obd-accent" size={20} />
            </div>
            <div>
              <h2 className="text-lg font-semibold">{t("dashboard.title")}</h2>
              <p className="text-xs text-obd-text-muted">{t("dashboard.engineData")}</p>
            </div>
          </div>
          <button
            onClick={() => setShowConfig(!showConfig)}
            className="p-2 rounded-lg bg-obd-surface/50 hover:bg-obd-surface border border-obd-border/50 hover:border-obd-accent/50 transition-colors"
            title={t("dashboard.configGauges")}
            aria-label={t("dashboard.configGauges")}
          >
            <Settings size={20} className="text-obd-accent" />
          </button>
        </div>

      {gauges.length > 0 && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {gauges.map((pid) => <PidGauge key={pid.pid} pid={pid} unitSystem={unitSystem} />)}
        </div>
      )}

      {/* Dynamic Data Cards */}
      {otherPids.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
          {otherPids.map((pidCode) => {
            const pidValue = pidData.get(pidCode)!;
            const converted = convertValue(pidValue.value ?? 0, pidValue.unit, unitSystem);
            return (
              <DataCard
                key={pidCode}
                icon={pidIconMap[pidCode] ?? <Circle size={16} />}
                label={pidValue.name}
                value={converted.value}
                unit={converted.unit}
                color={pidColorMap[pidCode] ?? "text-obd-text"}
                decimals={decimalsFor(converted.unit)}
              />
            );
          })}
        </div>
      )}

      {gauges.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {gauges.slice(0, MAX_CHARTS).map((pid) => <PidChart key={pid.pid} pid={pid} unitSystem={unitSystem} />)}
        </div>
      )}
      </div>

      {/* Configuration Modal */}
      {showConfig && (
        <Dialog labelledBy="dashboard-config-title" onClose={() => setShowConfig(false)}>
            <h3 id="dashboard-config-title" className="text-lg font-semibold">{t("dashboard.configGauges")}</h3>
            <p className="text-sm text-obd-text-muted">
              {t("dashboard.configDesc")}
            </p>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {Array.from(pidData.entries()).map(([pidCode, pidValue]) => (
                <label key={pidCode} className="flex items-center gap-3 p-3 rounded-lg hover:bg-obd-surface/50 cursor-pointer transition-colors">
                  <input
                    type="checkbox"
                    checked={selectedGauges.includes(pidCode)}
                    onChange={() => toggleGauge(pidCode)}
                    disabled={!selectedGauges.includes(pidCode) && selectedGauges.length >= MAX_GAUGES}
                    className="w-4 h-4 rounded border-obd-border bg-obd-surface accent-obd-accent"
                  />
                  <span className="flex-1 text-sm">{pidValue.name}</span>
                  <span className="text-xs text-obd-text-muted">{pidValue.unit}</span>
                </label>
              ))}
            </div>
            <div className="flex gap-2 pt-4">
              <button
                onClick={() => setShowConfig(false)}
                className="flex-1 px-4 py-2 rounded-lg bg-obd-surface border border-obd-border hover:bg-obd-surface/50 transition-colors"
              >
                {t("common.close")}
              </button>
            </div>
        </Dialog>
      )}
      {toast && <Toast message={toast.message} type={toast.type} onDismiss={dismissToast} />}
    </>
  );
}

function DataCard({
  icon,
  label,
  value,
  unit,
  color,
  decimals = 0,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  unit: string;
  color: string;
  decimals?: number;
}) {
  return (
    <div className="glass-card p-4">
      <div className="flex items-center gap-2 mb-2">
        <span className={color}>{icon}</span>
        <span className="text-xs text-obd-text-muted">{label}</span>
      </div>
      <div className="flex items-baseline gap-1">
        <span className="text-2xl font-semibold font-mono">
          {value.toFixed(decimals)}
        </span>
        <span className="text-xs text-obd-text-muted">{unit}</span>
      </div>
    </div>
  );
}
