import { useCallback, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { devError } from "@/lib/devlog";
import type { DtcCode } from "@/stores/vehicle";

type ClearResult = "OK" | "PARTIAL" | "UNVERIFIED";

const CLEAR_MESSAGES: Record<ClearResult, { key: string; type: "success" | "error" }> = {
  OK: { key: "dtc.clearSuccess", type: "success" },
  PARTIAL: { key: "dtc.clearPartial", type: "error" },
  UNVERIFIED: { key: "dtc.clearUnverified", type: "error" },
};

interface DtcActionsOptions {
  isDemo: boolean;
  vin: string;
  language: string;
  setDtcs: (codes: DtcCode[], vin: string) => void;
  failDtcRead: (error: string) => void;
  clearDemoDtcs: () => void;
  showToast: (message: string, type?: "success" | "error") => void;
  t: (key: string) => string;
}

export function useDtcActions(options: DtcActionsOptions) {
  const { isDemo, vin, language, setDtcs, failDtcRead, clearDemoDtcs, showToast, t } = options;
  const [isReading, setIsReading] = useState(false);
  const [isClearing, setIsClearing] = useState(false);

  const readAll = useCallback(async () => {
    setIsReading(true);
    try {
      setDtcs(await invoke<DtcCode[]>("read_all_dtcs", { lang: language }), isDemo ? "" : vin);
    } catch (e) {
      devError("ui", "Read DTCs failed: " + String(e));
      failDtcRead(String(e));
    } finally {
      setIsReading(false);
    }
  }, [isDemo, vin, language, setDtcs, failDtcRead]);

  const clearAll = useCallback(async () => {
    setIsClearing(true);
    try {
      const result = await invoke<ClearResult>("clear_dtcs", { confirmed: true });
      const message = CLEAR_MESSAGES[result] ?? CLEAR_MESSAGES.UNVERIFIED;
      // Show what the vehicle still stores rather than an assumed empty list.
      if (isDemo) clearDemoDtcs();
      else await readAll();
      showToast(t(message.key), message.type);
    } catch (e) {
      showToast(String(e), "error");
    } finally {
      setIsClearing(false);
    }
  }, [isDemo, clearDemoDtcs, readAll, showToast, t]);

  return { isReading, isClearing, readAll, clearAll };
}
