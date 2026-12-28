import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { PidValue } from "@/stores/vehicle";
import { PID } from "@/lib/livedata";
import Dashboard from "./Dashboard";

vi.mock("@/components/charts/LiveChart", () => ({ default: () => null }));

const rpm: PidValue = {
  pid: PID.RPM, name: "Engine speed", value: 900, unit: "RPM", min: 0, max: 8000, history: [], timestamp: 1,
};

describe("Dashboard page", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it.each(["null", "{}", "not json", '["x"]'])("still opens when the saved gauges are %s", (saved) => {
    localStorage.setItem("bricarobd_dashboard_gauges", saved);
    render(<Dashboard pidData={new Map([[PID.RPM, rpm]])} />);
    expect(screen.getByText("dashboard.title")).toBeInTheDocument();
  });
});
