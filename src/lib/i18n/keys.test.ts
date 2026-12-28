import { describe, expect, it, vi } from "vitest";
import i18n from "./index";

vi.unmock("react-i18next");

const frontend = import.meta.glob<string>(["/src/**/*.{ts,tsx}", "!/src/**/*.test.*", "!/src/lib/i18n/**"], {
  query: "?raw", import: "default", eager: true,
});
const backend = import.meta.glob<string>("/src-tauri/src/**/*.rs", { query: "?raw", import: "default", eager: true });

const translations = (language: string) => i18n.getResourceBundle(language, "translation") as Record<string, string>;
const placeholders = (text: string) => (text.match(/{{\w+}}/g) ?? []).sort();
const findKeys = (sources: Record<string, string>, pattern: RegExp) =>
  Object.values(sources).flatMap((source) => Array.from(source.matchAll(pattern), (match) => match[1]));

describe("translations", () => {
  const fr = translations("fr");
  const en = translations("en");

  it("have the same keys and values to insert in French and English", () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
    for (const key of Object.keys(fr)) expect(placeholders(fr[key]), key).toEqual(placeholders(en[key]));
  });

  it("exist for every key written in the interface", () => {
    const sections = new Set(Object.keys(fr).map((key) => key.split(".")[0]));
    const used = findKeys(frontend, /["'`]([a-z]\w*\.[\w.]+)["'`]/gi).filter((key) => sections.has(key.split(".")[0]));
    expect(used.length).toBeGreaterThan(100);
    expect(used.filter((key) => !(key in fr))).toEqual([]);
  });

  it("never present a clear as covering every control unit", () => {
    for (const texts of [fr, en]) expect(texts["dtc.clearSuccess"]).toContain("ABS");
  });

  it("exist for every monitor named by the backend", () => {
    const used = findKeys(backend, /"(monitors\.\w+)"/g);
    expect(used.length).toBeGreaterThan(10);
    expect(used.filter((key) => !(key in fr))).toEqual([]);
  });
});
