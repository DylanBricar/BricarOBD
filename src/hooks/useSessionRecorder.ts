import { useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { devError } from "@/lib/devlog";
import { DTC_NOT_READ } from "@/lib/sessions";
import type { ConnectionStatus, VehicleInfo } from "@/stores/connection";
import type { DtcCode, ReadState } from "@/stores/vehicle";

interface OpenSession {
  vehicle: VehicleInfo;
  codes: string[] | null;
}

/** Saves a session in the history when a real vehicle disconnects. Demo is never saved. */
export function useSessionRecorder(
  status: ConnectionStatus,
  vehicle: VehicleInfo | null,
  dtcs: DtcCode[],
  dtcRead: ReadState,
) {
  const sessionRef = useRef<OpenSession | null>(null);

  useEffect(() => {
    if (status === "connected" && vehicle) {
      const previous = sessionRef.current?.vehicle.vin === vehicle.vin ? sessionRef.current.codes : null;
      const codes = dtcRead.status === "done" ? dtcs.map((dtc) => dtc.code) : previous;
      sessionRef.current = { vehicle, codes };
      return;
    }
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;
    invoke("save_session_cmd", {
      vin: session.vehicle.vin,
      make: session.vehicle.make,
      model: session.vehicle.model,
      dtcCount: session.codes?.length ?? DTC_NOT_READ,
      notes: session.codes?.join(", ") ?? "",
      data: "",
    }).catch((e) => devError("ui", `Session not saved: ${String(e)}`));
  }, [status, vehicle, dtcs, dtcRead]);
}
