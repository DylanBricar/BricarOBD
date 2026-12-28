import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { useConnectionStore, type ConnectionStatus } from "@/stores/connection";
import { useCsvExport } from "./useCsvExport";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn().mockResolvedValue("/exports/file.csv") }));

const setup = (status: ConnectionStatus) => {
  const { result } = renderHook(() => ({ exportCsv: useCsvExport(vi.fn()), store: useConnectionStore() }));
  act(() => result.current.store.setStatus(status));
  return result;
};
const savedName = () => (vi.mocked(invoke).mock.calls[0][1] as { filename: string }).filename;

describe("useCsvExport()", () => {
  beforeEach(() => {
    vi.mocked(invoke).mockClear();
  });
  afterEach(() => {
    setup("disconnected");
  });

  it("marks simulated values, even when the demo has just ended", async () => {
    const result = setup("demo");
    act(() => result.current.store.setStatus("disconnected"));
    await act(() => result.current.exportCsv("bricarobd_recording", [["a"]]));
    expect(savedName()).toMatch(/^demo_bricarobd_recording/);
  });

  it("does not mark real values", async () => {
    const result = setup("connected");
    await act(() => result.current.exportCsv("bricarobd_dtc", [["a"]]));
    expect(savedName()).toMatch(/^bricarobd_dtc/);
  });

  it("does not mark saved sessions exported during a demo", async () => {
    const result = setup("demo");
    await act(() => result.current.exportCsv("bricarobd_sessions", [["a"]], false));
    expect(savedName()).toMatch(/^bricarobd_sessions/);
  });
});
