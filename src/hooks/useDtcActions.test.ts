import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { useDtcActions } from "./useDtcActions";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@/lib/devlog");

const remaining = [{ code: "P0420", description: "", status: "permanent", source: "OBD Mode 0A" }];
const setup = (isDemo = false) => {
  const spies = { setDtcs: vi.fn(), failDtcRead: vi.fn(), clearDemoDtcs: vi.fn(), showToast: vi.fn() };
  const { result } = renderHook(() =>
    useDtcActions({ isDemo, vin: "VIN-A", language: "fr", t: (key) => key, ...spies }));
  return { result, ...spies };
};
const answer = (answers: Record<string, unknown>) =>
  vi.mocked(invoke).mockImplementation((command) =>
    answers[command] instanceof Error ? Promise.reject(answers[command]) : Promise.resolve(answers[command]));

describe("useDtcActions()", () => {
  beforeEach(() => {
    vi.mocked(invoke).mockReset();
  });

  it.each([
    ["OK", "dtc.clearSuccess", "success"],
    ["PARTIAL", "dtc.clearPartial", "error"],
    ["UNVERIFIED", "dtc.clearUnverified", "error"],
  ])("tells the truth about a clear that ends as %s", async (outcome, message, type) => {
    answer({ clear_dtcs: outcome, read_all_dtcs: remaining });
    const { result, setDtcs, showToast } = setup();
    await act(() => result.current.clearAll());
    expect(showToast).toHaveBeenCalledWith(message, type);
    expect(setDtcs).toHaveBeenCalledWith(remaining, "VIN-A");
  });

  it("keeps the list when the clear is refused", async () => {
    answer({ clear_dtcs: new Error("engine running") });
    const { result, setDtcs, clearDemoDtcs, showToast } = setup();
    await act(() => result.current.clearAll());
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining("engine running"), "error");
    expect(setDtcs).not.toHaveBeenCalled();
    expect(clearDemoDtcs).not.toHaveBeenCalled();
  });

  it("reports a failed read instead of an empty list", async () => {
    answer({ read_all_dtcs: new Error("no answer") });
    const { result, setDtcs, failDtcRead } = setup();
    await act(() => result.current.readAll());
    expect(failDtcRead).toHaveBeenCalledWith(expect.stringContaining("no answer"));
    expect(setDtcs).not.toHaveBeenCalled();
    expect(result.current.isReading).toBe(false);
  });

  it("does not attach demo codes to a vehicle", async () => {
    answer({ read_all_dtcs: remaining });
    const { result, setDtcs } = setup(true);
    await act(() => result.current.readAll());
    expect(setDtcs).toHaveBeenCalledWith(remaining, "");
  });
});
