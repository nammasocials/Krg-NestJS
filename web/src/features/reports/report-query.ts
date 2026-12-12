import type { ReportDef } from "./report-config";

export type FilterValues = Record<string, string>;

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Today in India as YYYY-MM-DD. */
export const todayIst = (now: Date = new Date()): string => new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

/** First day of the financial year (April to March) that contains a YYYY-MM-DD date. */
export function financialYearStart(date: string): string {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  return `${month >= 4 ? year : year - 1}-04-01`;
}

/** What the filters show before the person changes anything: this financial year up to today. */
export function defaultFilters(def: ReportDef, today: string = todayIst()): FilterValues {
  const values: FilterValues = {};
  for (const f of def.fields) {
    if (f.kind === "date") values[f.key] = f.key === "from" ? financialYearStart(today) : today;
    else values[f.key] = f.initial ?? "";
  }
  return values;
}

/** `?a=1&b=2` of the filters that have a value; fields the report does not have are never sent. */
export function buildReportSearch(def: ReportDef, values: FilterValues): string {
  const p = new URLSearchParams();
  for (const f of def.fields) {
    const v = (values[f.key] ?? "").trim();
    if (v) p.set(f.key, v);
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** The label of the first required filter that is empty, or null when the report can run. */
export function missingFilter(def: ReportDef, values: FilterValues): string | null {
  return def.fields.find((f) => f.required && !(values[f.key] ?? "").trim())?.label ?? null;
}

/** A period that cannot be sent: `from` after `to`. */
export function periodProblem(values: FilterValues): string | null {
  const { from, to } = values;
  return from && to && from > to ? "“From” must not be after “To”." : null;
}

/** `sales-summary-2026-12-12.pdf` */
export const reportFileName = (name: string, format: "pdf" | "xlsx", today: string = todayIst()) => `${name}-${today}.${format}`;
