import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function escapeCSV(value: string | number): string {
  if (typeof value === "number") return String(value);
  const str = value;
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  const escaped = neutralized.replace(/"/g, '""');
  if (/[,"\n\r]/.test(str) || neutralized !== str) {
    return `"${escaped}"`;
  }
  return escaped;
}
