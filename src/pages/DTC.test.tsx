import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { DtcCode, ReadState } from "@/stores/vehicle";
import DTC from "./DTC";

vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const code: DtcCode = { code: "P0420", description: "Catalyst", status: "active", source: "OBD Mode 03" };
const show = (dtcRead: ReadState, dtcs: DtcCode[] = []) => {
  const actions = { isReading: false, isClearing: false, readAll: vi.fn(), clearAll: vi.fn() };
  const unread: ReadState = { status: "unread" };
  render(
    <DTC
      vehicle={{
        dtcs, dtcRead, dtcHistory: [],
        mode06Results: [], mode06Read: unread, isLoadingMode06: false, loadMode06Results: vi.fn(),
        freezeFrame: [], freezeFrameRead: unread, isLoadingFreezeFrame: false, loadFreezeFrame: vi.fn(),
      }}
      vehicleInfo={{ vin: "V", make: "Citroën", model: "C3", year: 2010, protocol: "CAN" }}
      actions={actions}
    />,
  );
  return actions;
};

describe("DTC page", () => {
  it("says 'no fault' only after a successful read", () => {
    show({ status: "done" });
    expect(screen.getByText("dtc.noCode")).toBeInTheDocument();
  });

  it.each<ReadState>([{ status: "unread" }, { status: "failed", error: "no answer" }])(
    "does not say 'no fault' when the read is $status",
    (state) => {
      show(state);
      expect(screen.queryByText("dtc.noCode")).not.toBeInTheDocument();
      expect(screen.getByText("dtc.notReadHint")).toBeInTheDocument();
    },
  );

  it("clears only after the confirmation", () => {
    const actions = show({ status: "done" }, [code]);
    fireEvent.click(screen.getByText("dtc.clearAll"));
    expect(actions.clearAll).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByText("dtc.clearAll")[1]);
    expect(actions.clearAll).toHaveBeenCalledOnce();
  });

  it("opens the search in the system browser", () => {
    show({ status: "done" }, [code]);
    fireEvent.click(screen.getByText("P0420"));
    fireEvent.click(screen.getByText("dtc.webSearch"));
    expect(openUrl).toHaveBeenCalledWith("https://www.google.com/search?q=P0420%20Citro%C3%ABn%20C3%20diagnostic%20repair%20fix");
  });
});
