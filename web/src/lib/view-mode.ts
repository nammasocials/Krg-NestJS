"use client";

import { useCallback, useSyncExternalStore } from "react";

export type ViewMode = "table" | "grid";
const KEY = "krg.listView";
const EVENT = "krg:list-view";

const read = (): ViewMode => {
  try {
    return window.localStorage.getItem(KEY) === "grid" ? "grid" : "table";
  } catch {
    return "table";
  }
};

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};

/** The list layout (table or grid), remembered in this browser and shared by all lists. */
export function useViewMode(): [ViewMode, (mode: ViewMode) => void] {
  const mode = useSyncExternalStore(subscribe, read, () => "table" as ViewMode);
  const set = useCallback((next: ViewMode) => {
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      /* private mode: the choice just lasts until reload */
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [mode, set];
}
