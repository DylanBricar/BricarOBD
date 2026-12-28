import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { makeCSVFilename, saveCSVFile, type CsvRow } from "@/lib/csv";
import { escapeCSV } from "@/lib/utils";

type ShowToast = (message: string, type?: "success" | "error") => void;

/** Saves rows as CSV and tells the user where the file is, or why it was not saved. */
export function useCsvExport(showToast: ShowToast) {
  const { t } = useTranslation();
  return useCallback(async (prefix: string, rows: CsvRow[]) => {
    try {
      const content = rows.map((row) => row.map(escapeCSV).join(",")).join("\n");
      const path = await saveCSVFile(content, makeCSVFilename(prefix));
      showToast(`${t("liveData.exportSuccess")}: ${path}`);
    } catch (e) {
      showToast(`${t("common.error")}: ${String(e)}`, "error");
    }
  }, [showToast, t]);
}
