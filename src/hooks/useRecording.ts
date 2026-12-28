import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PidValue } from "@/stores/vehicle";
import { csvHeader, pidRow } from "@/lib/livedata";
import type { CsvRow } from "@/lib/csv";
import { useCsvExport } from "./useCsvExport";

const MAX_ROWS = 250_000;

export interface Recording {
  isRecording: boolean;
  duration: number;
  start: () => void;
  stop: () => void;
  /** Chooses what is recorded; null records every parameter. */
  setRecordedPids: (pids: Set<number> | null) => void;
}

/** Records live values. Goes on when the page changes, and saves the file if the link is lost. */
export function useRecording(
  pidData: Map<number, PidValue>,
  isConnected: boolean,
  showToast: (message: string, type?: "success" | "error") => void,
): Recording {
  const { t } = useTranslation();
  const exportCsv = useCsvExport(showToast);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [duration, setDuration] = useState(0);
  const rowsRef = useRef<CsvRow[]>([]);
  const lastSeenRef = useRef(new Map<number, number>());
  const recordedPidsRef = useRef<Set<number> | null>(null);
  const isRecording = startedAt !== null;

  const start = useCallback(() => {
    rowsRef.current = [];
    lastSeenRef.current = new Map();
    setDuration(0);
    setStartedAt(Date.now());
  }, []);

  const stop = useCallback(() => {
    const rows = rowsRef.current;
    rowsRef.current = [];
    setStartedAt(null);
    if (rows.length === 0) showToast(t("liveData.noRecordingData"), "error");
    else void exportCsv("bricarobd_recording", [csvHeader(t), ...rows]);
  }, [exportCsv, showToast, t]);

  const setRecordedPids = useCallback((pids: Set<number> | null) => {
    recordedPidsRef.current = pids;
  }, []);

  useEffect(() => {
    if (startedAt === null) return;
    const timer = setInterval(() => setDuration(Math.floor((Date.now() - startedAt) / 1000)), 500);
    return () => clearInterval(timer);
  }, [startedAt]);

  useEffect(() => {
    if (startedAt === null) return;
    for (const pid of pidData.values()) {
      if (recordedPidsRef.current && !recordedPidsRef.current.has(pid.pid)) continue;
      // A value that was not measured again must not look like a new measure.
      if (pid.timestamp <= (lastSeenRef.current.get(pid.pid) ?? 0)) continue;
      lastSeenRef.current.set(pid.pid, pid.timestamp);
      rowsRef.current.push(pidRow(pid));
    }
    if (rowsRef.current.length > MAX_ROWS) rowsRef.current = rowsRef.current.slice(-MAX_ROWS);
  }, [pidData, startedAt]);

  useEffect(() => {
    if (!isConnected && isRecording) stop();
  }, [isConnected, isRecording, stop]);

  return useMemo(
    () => ({ isRecording, duration, start, stop, setRecordedPids }),
    [isRecording, duration, start, stop, setRecordedPids],
  );
}
