import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import type { PidValue } from "@/stores/vehicle";
import { useRecording } from "./useRecording";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn().mockResolvedValue("/exports/file.csv") }));

const pid = (id: number, value: number, timestamp: number): [number, PidValue] =>
  [id, { pid: id, name: `P${id}`, value, unit: "V", min: 0, max: 20, history: [], timestamp }];
const savedRows = () => {
  const args = vi.mocked(invoke).mock.calls[0][1] as { content: string };
  return args.content.split("\n").slice(1).map((row) => row.split(",").slice(2, 4).join("="));
};
const setup = () => {
  const showToast = vi.fn();
  const hook = renderHook(
    (props: { data: Map<number, PidValue>; isConnected: boolean }) => useRecording(props.data, props.isConnected, showToast),
    { initialProps: { data: new Map([pid(1, 12, 1000), pid(2, 5, 1000)]), isConnected: true } },
  );
  return { ...hook, showToast };
};

describe("useRecording()", () => {
  beforeEach(() => {
    vi.mocked(invoke).mockClear();
  });

  it("writes each measure once and keeps a parameter that stopped answering", async () => {
    const { result, rerender } = setup();
    act(() => result.current.start());
    rerender({ data: new Map([pid(1, 13, 2000), pid(2, 5, 1000)]), isConnected: true });
    rerender({ data: new Map([pid(1, 14, 3000)]), isConnected: true });
    await act(async () => result.current.stop());
    expect(savedRows()).toEqual(["P1=12", "P2=5", "P1=13", "P1=14"]);
  });

  it("saves the file when the connection is lost", async () => {
    const { result, rerender } = setup();
    act(() => result.current.start());
    await act(async () => rerender({ data: new Map(), isConnected: false }));
    expect(savedRows()).toEqual(["P1=12", "P2=5"]);
    expect(result.current.isRecording).toBe(false);
  });

  it("records only the chosen parameters", async () => {
    const { result } = setup();
    act(() => {
      result.current.setRecordedPids(new Set([2]));
      result.current.start();
    });
    await act(async () => result.current.stop());
    expect(savedRows()).toEqual(["P2=5"]);
  });
});
