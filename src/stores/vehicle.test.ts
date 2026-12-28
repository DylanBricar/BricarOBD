import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { refreshConnectionStatus } from "./connection";
import { useVehicleData } from "./vehicle";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@/lib/devlog");
vi.mock("./connection", () => ({ refreshConnectionStatus: vi.fn().mockResolvedValue(undefined) }));

const rpm = (timestamp: number) =>
  ({ pid: 12, name: "RPM", value: 800, unit: "RPM", min: 0, max: 16383, history: [], timestamp });
const dtc = { code: "P0420", description: "", status: "active" as const, source: "OBD Mode 03" };
const polls = () => vi.mocked(invoke).mock.calls.filter(([command]) => command.startsWith("get_pid_data")).length;

describe("useVehicleData()", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(invoke).mockReset().mockImplementation(async (command) =>
      command.startsWith("get_pid_data") ? [rpm(Date.now())] : undefined);
    vi.mocked(refreshConnectionStatus).mockClear();
    localStorage.clear();
  });
  afterEach(() => vi.useRealTimers());

  it("checks the link and drops old values when nothing answers any more", async () => {
    const { result } = renderHook(() => useVehicleData());
    await act(async () => result.current.startRealPolling(1000, "Peugeot"));
    expect(result.current.pidData.size).toBe(1);
    vi.mocked(invoke).mockRejectedValue(new Error("lost"));
    await act(() => vi.advanceTimersByTimeAsync(32_000));
    expect(refreshConnectionStatus).toHaveBeenCalled();
    expect(result.current.pidData.size).toBe(0);
  });

  it("does not restart a paused read when the interval changes", async () => {
    const { result } = renderHook(() => useVehicleData());
    await act(async () => result.current.startRealPolling(1000, ""));
    act(() => result.current.pausePolling());
    const before = polls();
    act(() => result.current.changeRefreshRate(500));
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(polls()).toBe(before);
    await act(async () => result.current.resumePolling());
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(polls()).toBe(before + 3);
    expect(invoke).not.toHaveBeenCalledWith("scan_ecus", expect.anything());
  });

  it("never writes demo codes in the real history", async () => {
    const { result } = renderHook(() => useVehicleData());
    await act(async () => result.current.startDemoPolling());
    expect(result.current.dtcs.length).toBeGreaterThan(0);
    act(() => result.current.setDtcs([dtc], ""));
    expect(localStorage.getItem("bricarobd_dtc_history")).toBeNull();
  });

  it("forgets the previous vehicle, including reads still in progress", async () => {
    let finishRead: (rows: unknown[]) => void = () => {};
    const { result } = renderHook(() => useVehicleData());
    act(() => {
      result.current.beginVehicle("VIN-A");
      result.current.setDtcs([dtc], "VIN-A");
    });
    vi.mocked(invoke).mockImplementation(() => new Promise((resolve) => { finishRead = resolve; }));
    act(() => void result.current.loadMode06Results());
    act(() => result.current.beginVehicle("VIN-B"));
    await act(async () => finishRead([{ name: "test of A" }]));
    expect(result.current.mode06Results).toEqual([]);
    expect(result.current.dtcs).toEqual([]);
    expect(result.current.dtcRead.status).toBe("unread");
    expect(result.current.dtcHistory).toEqual([]);
  });

  it("keeps the error of a failed read", async () => {
    vi.mocked(invoke).mockRejectedValue("bus busy");
    const { result } = renderHook(() => useVehicleData());
    await act(() => result.current.loadMonitors());
    expect(result.current.monitorsRead).toEqual({ status: "failed", error: "bus busy" });
  });
});
