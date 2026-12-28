import type { VehicleInfo } from "@/stores/connection";

export type SearchPlatform = "google" | "youtube";

/** The two addresses allowed by the opener permission of the main window. */
export function dtcSearchUrl(platform: SearchPlatform, code: string, vehicle: VehicleInfo | null, language: string) {
  const words = language === "fr" ? ["diagnostic", "réparation"] : ["diagnostic", "repair", "fix"];
  const query = encodeURIComponent([code, vehicle?.make, vehicle?.model, ...words].filter(Boolean).join(" "));
  return platform === "google"
    ? `https://www.google.com/search?q=${query}`
    : `https://www.youtube.com/results?search_query=${query}`;
}
