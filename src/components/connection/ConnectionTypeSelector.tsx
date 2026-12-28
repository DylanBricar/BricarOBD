import { Bluetooth, Plug, Smartphone } from "lucide-react";
import { cn } from "@/lib/utils";

interface ConnectionTypeSelectorProps {
  connectionType: "usb" | "wifi" | "usb_android" | "ble";
  onTypeChange: (type: "usb" | "wifi" | "usb_android" | "ble") => void;
  isConnected: boolean;
  isAndroid: boolean;
  t: (key: string) => string;
}

export default function ConnectionTypeSelector({
  connectionType,
  onTypeChange,
  isConnected,
  isAndroid,
  t,
}: ConnectionTypeSelectorProps) {
  return (
    <div className="flex gap-2">
      <button
        aria-pressed={connectionType === "usb"}
        onClick={() => onTypeChange("usb")}
        disabled={isConnected}
        className={cn(
          "flex-1 px-3 py-2 rounded-lg text-xs font-medium transition-colors border",
          connectionType === "usb"
            ? "bg-obd-accent text-obd-bg border-obd-accent"
            : "bg-obd-border/20 text-obd-text-muted border-obd-border/30 hover:bg-obd-border/40",
          isConnected && "opacity-50 cursor-not-allowed"
        )}
      >
        {t("connection.usb")}
      </button>
      <button
        aria-pressed={connectionType === "wifi"}
        onClick={() => onTypeChange("wifi")}
        disabled={isConnected}
        className={cn(
          "flex-1 px-3 py-2 rounded-lg text-xs font-medium transition-colors border",
          connectionType === "wifi"
            ? "bg-obd-accent text-obd-bg border-obd-accent"
            : "bg-obd-border/20 text-obd-text-muted border-obd-border/30 hover:bg-obd-border/40",
          isConnected && "opacity-50 cursor-not-allowed"
        )}
      >
        <Smartphone size={14} className="inline mr-1" />
        {t("connection.wifi")}
      </button>
      {isAndroid && (
        <>
          <button
            onClick={() => onTypeChange("usb_android")}
            disabled={isConnected}
            className={cn(
              "flex-1 px-3 py-2 rounded-lg text-xs font-medium transition-colors border",
              connectionType === "usb_android"
                ? "bg-obd-accent text-obd-bg border-obd-accent"
                : "bg-obd-border/20 text-obd-text-muted border-obd-border/30 hover:bg-obd-border/40",
              isConnected && "opacity-50 cursor-not-allowed"
            )}
          >
            <Plug size={14} className="inline mr-1" />
            {t("connection.usb")}
          </button>
          <button
            onClick={() => onTypeChange("ble")}
            disabled={isConnected}
            className={cn(
              "flex-1 px-3 py-2 rounded-lg text-xs font-medium transition-colors border",
              connectionType === "ble"
                ? "bg-obd-accent text-obd-bg border-obd-accent"
                : "bg-obd-border/20 text-obd-text-muted border-obd-border/30 hover:bg-obd-border/40",
              isConnected && "opacity-50 cursor-not-allowed"
            )}
          >
            <Bluetooth size={14} className="inline mr-1" />
            {t("connection.bluetooth")}
          </button>
        </>
      )}
    </div>
  );
}
