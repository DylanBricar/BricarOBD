import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { i18n as I18n } from "i18next";
import { devError } from "@/lib/devlog";
import { setThemeMode, type ThemeMode } from "@/stores/theme";

interface AppSettings {
  language: string;
  defaultBaudRate: number;
  theme: string;
}

const THEMES = ["system", "dark", "light"];

/** Loads the saved settings, then saves changes. Never saves before the load has ended. */
export function useSettingsSync(
  i18n: I18n,
  baudRate: number,
  setBaudRate: (baudRate: number) => void,
  themeMode: ThemeMode,
) {
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    invoke<AppSettings>("get_settings")
      .then(async (settings) => {
        if (cancelled) return;
        if (settings.language && settings.language !== i18n.language) await i18n.changeLanguage(settings.language);
        if (settings.defaultBaudRate) setBaudRate(settings.defaultBaudRate);
        if (THEMES.includes(settings.theme)) setThemeMode(settings.theme as ThemeMode);
        if (!cancelled) setIsLoaded(true);
      })
      .catch((e) => devError("ui", `Settings not loaded: ${String(e)}`));
    return () => {
      cancelled = true;
    };
  }, [i18n, setBaudRate]);

  useEffect(() => {
    document.documentElement.lang = i18n.language;
    invoke("set_language", { lang: i18n.language }).catch((e) => devError("ui", `Language: ${String(e)}`));
  }, [i18n.language]);

  useEffect(() => {
    if (!isLoaded) return;
    invoke("save_settings", {
      settings: { language: i18n.language, defaultBaudRate: baudRate, theme: themeMode },
    }).catch((e) => devError("ui", `Settings not saved: ${String(e)}`));
  }, [isLoaded, i18n.language, baudRate, themeMode]);
}
