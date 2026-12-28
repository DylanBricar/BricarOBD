import { Car, Fingerprint, Radio, KeyRound } from "lucide-react";
import InfoRow from "./InfoRow";
import type { VehicleInfo } from "@/stores/connection";

interface VehicleInfoCardProps {
  vehicle: VehicleInfo | null;
  status: string;
  error?: string | null;
  t: (key: string) => string;
}

export default function VehicleInfoCard({
  vehicle,
  status,
  error,
  t,
}: VehicleInfoCardProps) {
  return (
    <div className="glass-card p-5 space-y-4">
      <h3 className="text-sm font-semibold text-obd-text-secondary">
        {t("connection.vehicle")}
      </h3>

      {vehicle ? (
        <div className="space-y-3">
          <div className="p-4 rounded-lg bg-obd-accent/5 border border-obd-accent/15">
            <div className="flex items-center gap-3">
              <Car size={24} className="text-obd-accent" />
              <div>
                <p className="font-semibold text-obd-text">
                  {vehicle.make} {vehicle.model}
                </p>
                {vehicle.year > 0 && <p className="text-xs text-obd-text-muted">{vehicle.year}</p>}
              </div>
            </div>
          </div>
          <div className="space-y-2">
            <InfoRow icon={<Fingerprint size={14} />} label={t("connection.vin")} value={vehicle.vin} mono />
            <InfoRow icon={<Radio size={14} />} label={t("connection.protocol")} value={vehicle.protocol} />
            <InfoRow icon={<KeyRound size={14} />} label={t("connection.elmVersion")} value={vehicle.elmVersion ?? ""} />
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-8 text-obd-text-muted">
          <Car size={48} strokeWidth={1} className="mb-3 opacity-20" />
          <p className="text-sm">{t("connection.disconnected")}</p>
        </div>
      )}

      {status === "error" && (
        <div role="alert" className="space-y-1 rounded-lg border border-obd-danger/20 bg-obd-danger/10 p-3 text-xs text-obd-danger">
          <p className="font-semibold">{t("connection.errorMessage")}</p>
          {error && <p className="break-words">{error}</p>}
        </div>
      )}
    </div>
  );
}
