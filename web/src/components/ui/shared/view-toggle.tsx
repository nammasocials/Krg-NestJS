"use client";

import { LayoutGrid, Table2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ViewMode } from "@/lib/view-mode";

/** Table / grid switch for the list pages. */
export function ViewToggle({ value, onChange }: { value: ViewMode; onChange: (mode: ViewMode) => void }) {
  const item = (mode: ViewMode, label: string, Icon: typeof Table2) => (
    <button
      type="button"
      aria-pressed={value === mode}
      onClick={() => onChange(mode)}
      className={cn(
        "inline-flex h-10 items-center gap-1.5 px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
        value === mode ? "bg-brand-primary text-white" : "bg-white text-gray-700 hover:bg-gray-50",
      )}
    >
      <Icon className="size-4" aria-hidden="true" /> <span className="hidden sm:inline">{label}</span>
      <span className="sr-only sm:hidden">{label}</span>
    </button>
  );
  return (
    <div role="group" aria-label="List layout" className="inline-flex shrink-0 overflow-hidden rounded-lg border border-gray-300">
      {item("table", "Table", Table2)}
      {item("grid", "Grid", LayoutGrid)}
    </div>
  );
}
