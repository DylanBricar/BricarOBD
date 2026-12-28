export function formatCatalogSize(bytes: number, language: string): string {
  return `${Math.round(bytes / 1024 / 1024)} ${language === "fr" ? "Mo" : "MB"}`;
}
