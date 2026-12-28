import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import type { ConnectionStatus, VehicleInfo } from "@/stores/connection";
import { useConnectionEffects } from "./useConnectionEffects";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@/lib/devlog");

const car: VehicleInfo = { vin: "VIN-A", make: "Peugeot", model: "", year: 2010, protocol: "CAN" };
const t = (key: string) => key;
const setup = (status: ConnectionStatus) => {
  const actions = {
    startDemoPolling: vi.fn(), startRealPolling: vi.fn(), stopPolling: vi.fn(), beginVehicle: vi.fn(),
    setDtcs: vi.fn(), failDtcRead: vi.fn(), setMonitors: vi.fn(), failMonitorsRead: vi.fn(), setEcus: vi.fn(),
  };
  const showToast = vi.fn();
  const hook = renderHook(
    (props: { status: ConnectionStatus }) => useConnectionEffects(props.status, car, actions, "fr", showToast, t),
    { initialProps: { status } },
  );
  return { ...hook, actions };
};
const answer = (answers: Record<string, unknown>) =>
  vi.mocked(invoke).mockImplementation((command) =>
    answers[command] instanceof Error ? Promise.reject(answers[command]) : Promise.resolve(answers[command]));
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

describe("useConnectionEffects()", () => {
  beforeEach(() => {
    vi.mocked(invoke).mockReset();
  });

  it("goes on with the vehicle when the codes cannot be read, and says so", async () => {
    answer({
      read_all_dtcs: new Error("no answer"), scan_ecus: [], get_monitors: new Error("bus busy"),
      discover_vehicle_params: { standardPids: 3, manufacturerDids: 0, complete: true },
    });
    const { result, actions } = setup("connected");
    await settle();
    expect(actions.failDtcRead).toHaveBeenCalledWith(expect.stringContaining("no answer"));
    expect(actions.setDtcs).not.toHaveBeenCalled();
    expect(actions.failMonitorsRead).toHaveBeenCalledWith(expect.stringContaining("bus busy"));
    expect(actions.startRealPolling).toHaveBeenCalledWith(1000, "Peugeot");
    expect(result.current.isDiscoveryComplete).toBe(true);
  });

  it("ignores an answer that arrives after the disconnection", async () => {
    let finishRead: (codes: unknown[]) => void = () => {};
    vi.mocked(invoke).mockImplementation(() => new Promise((resolve) => { finishRead = resolve; }));
    const { rerender, actions } = setup("connected");
    rerender({ status: "disconnected" });
    await act(async () => finishRead([]));
    expect(actions.setDtcs).not.toHaveBeenCalled();
    expect(actions.stopPolling).toHaveBeenCalled();
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("clears the vehicle data when the link is lost", () => {
    answer({});
    const { actions } = setup("error");
    expect(actions.stopPolling).toHaveBeenCalled();
  });
});
