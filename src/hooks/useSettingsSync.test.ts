import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import type { i18n as I18n } from "i18next";
import { useSettingsSync } from "./useSettingsSync";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@/lib/devlog");

const i18n = { language: "fr", changeLanguage: vi.fn() } as unknown as I18n;
const setBaudRate = vi.fn();
const saves = () => vi.mocked(invoke).mock.calls.filter(([command]) => command === "save_settings");

describe("useSettingsSync()", () => {
  beforeEach(() => {
    vi.mocked(invoke).mockReset();
  });

  it("does not overwrite the saved settings with defaults before they are read", async () => {
    let finishLoad: (settings: unknown) => void = () => {};
    vi.mocked(invoke).mockImplementation((command) =>
      command === "get_settings" ? new Promise((resolve) => { finishLoad = resolve; }) : Promise.resolve());
    renderHook(() => useSettingsSync(i18n, 38400, setBaudRate, "system"));
    expect(saves()).toHaveLength(0);
    await act(async () => finishLoad({ language: "fr", defaultBaudRate: 115200, theme: "dark" }));
    expect(setBaudRate).toHaveBeenCalledWith(115200);
    expect(saves().length).toBeGreaterThan(0);
  });

  it("does not save after a failed read", async () => {
    vi.mocked(invoke).mockImplementation((command) =>
      command === "get_settings" ? Promise.reject(new Error("locked")) : Promise.resolve());
    await act(async () => { renderHook(() => useSettingsSync(i18n, 38400, setBaudRate, "system")); });
    expect(saves()).toHaveLength(0);
  });

  it("tells screen readers the language of the page", () => {
    vi.mocked(invoke).mockResolvedValue({});
    renderHook(() => useSettingsSync(i18n, 38400, setBaudRate, "system"));
    expect(document.documentElement.lang).toBe("fr");
  });
});
