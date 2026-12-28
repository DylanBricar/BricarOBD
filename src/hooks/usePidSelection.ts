import { useCallback, useMemo, useState } from "react";

const STORAGE_KEY = "bricarobd_selected_pids";

function loadSelection(): number[] | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    return Array.isArray(saved) ? saved.filter((pid) => typeof pid === "number") : null;
  } catch {
    return null;
  }
}

/** Parameters shown in the live table. Without a choice, or on a vehicle that has none of them, all. */
export function usePidSelection(available: number[]) {
  const [choice, setChoice] = useState(loadSelection);

  const selected = useMemo(() => {
    if (choice === null) return new Set(available);
    const known = available.filter((pid) => choice.includes(pid));
    return new Set(known.length === 0 && choice.length > 0 ? available : known);
  }, [available, choice]);

  const select = useCallback((next: Set<number>) => {
    const isAll = available.length > 0 && available.every((pid) => next.has(pid));
    const saved = isAll ? null : [...next];
    setChoice(saved);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch {
      // Storage disabled: the choice lasts until the page is left.
    }
  }, [available]);

  return { selected, isAll: choice === null, select };
}
