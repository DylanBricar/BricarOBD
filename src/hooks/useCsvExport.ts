import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useConnectionStore } from "@/stores/connection";
import { makeCSVFilename, saveCSVFile, type CsvRow } from "@/lib/csv";
import { escapeCSV } from "@/lib/utils";

type ShowToast = (message: string, type?: "success" | "error") => void;

/** Saves rows as CSV and tells the user where the file is, or why it was not saved. */
export function useCsvExport(showToast: ShowToast) {
  const { t } = useTranslation();
  const { status } = useConnectionStore();
  // Kept after a disconnection, when a recording in progress is saved.
  const isDemoRef = useRef(status === "demo");

  useEffect(() => {
    if (status === "demo" || status === "connected") isDemoRef.current = status === "demo";
  }, [status]);

  /** `isVehicleData`: false for saved sessions, which never come from the demo. */
  return useCallback(async (prefix: string, rows: CsvRow[], isVehicleData = true) => {
    const name = isVehicleData && isDemoRef.current ? `demo_${prefix}` : prefix;
    try {
      const content = rows.map((row) => row.map(escapeCSV).join(",")).join("\n");
      const path = await saveCSVFile(content, makeCSVFilename(name));
      showToast(`${t("liveData.exportSuccess")}: ${path}`);
    } catch (e) {
      showToast(`${t("common.error")}: ${String(e)}`, "error");
    }
  }, [showToast, t]);
}
