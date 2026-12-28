import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import type { ConnectionStatus, VehicleInfo } from "@/stores/connection";
import type { DtcCode, ReadState } from "@/stores/vehicle";
import { useSessionRecorder } from "./useSessionRecorder";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn().mockResolvedValue(1) }));
vi.mock("@/lib/devlog");

const car: VehicleInfo = { vin: "VIN-A", make: "Peugeot", model: "207", year: 2010, protocol: "CAN" };
const dtc: DtcCode = { code: "P0420", description: "", status: "active", source: "OBD Mode 03" };

interface Props {
  status: ConnectionStatus;
  vehicle: VehicleInfo | null;
  dtcs: DtcCode[];
  read: ReadState;
}

const run = (...steps: Props[]) => {
  const hook = renderHook((p: Props) => useSessionRecorder(p.status, p.vehicle, p.dtcs, p.read), { initialProps: steps[0] });
  steps.slice(1).forEach((step) => hook.rerender(step));
};
const closed: Props = { status: "disconnected", vehicle: null, dtcs: [], read: { status: "unread" } };

describe("useSessionRecorder()", () => {
  beforeEach(() => {
    vi.mocked(invoke).mockClear();
  });

  it("saves the codes although they are erased by the disconnection itself", () => {
    run({ status: "connected", vehicle: car, dtcs: [dtc], read: { status: "done" } }, closed);
    expect(invoke).toHaveBeenCalledExactlyOnceWith(
      "save_session_cmd",
      expect.objectContaining({ vin: "VIN-A", dtcCount: 1, notes: "P0420" }),
    );
  });

  it("does not record 'no code' when the read failed", () => {
    run({ status: "connected", vehicle: car, dtcs: [], read: { status: "failed" } }, { ...closed, status: "error" });
    expect(invoke).toHaveBeenCalledWith("save_session_cmd", expect.objectContaining({ dtcCount: -1 }));
  });

  it("never saves a demo", () => {
    run({ status: "demo", vehicle: car, dtcs: [dtc], read: { status: "done" } }, closed);
    expect(invoke).not.toHaveBeenCalled();
  });
});
