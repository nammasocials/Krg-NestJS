export const REPORT_NAMES = [
  "sales-summary",
  "sales-by-customer",
  "sales-by-product",
  "customer-ledger",
  "stock-valuation",
  "audit-trail",
] as const;
export type ReportName = (typeof REPORT_NAMES)[number];

/**
 * `money` is whole paise, `int` a count, `date` a YYYY-MM-DD calendar date (India),
 * `datetime` an ISO instant (shown in India time).
 */
export type ColumnType = "text" | "money" | "int" | "date" | "datetime";

export interface ReportColumn {
  key: string;
  label: string;
  type: ColumnType;
  /** PDF width: "*" shares the free space, "auto" fits the content, a number is points. Defaults: text "*", the rest "auto". */
  width?: "*" | "auto" | number;
}

export type Cell = string | number | null;
export type ReportRow = Record<string, Cell>;

export interface ReportSection {
  title: string;
  columns: ReportColumn[];
  rows: ReportRow[];
}

/** One shape for every report, so screen, PDF and Excel are drawn by one renderer each. */
export interface ReportResult {
  name: ReportName;
  title: string;
  /** Human-readable filters, for example "Period: 01 Apr 2026 to 12 Dec 2026". */
  filters: string[];
  /** Short remarks printed under the title (what the figures mean, what is not recorded). */
  notes: string[];
  columns: ReportColumn[];
  rows: ReportRow[];
  totals?: ReportRow;
  sections?: ReportSection[];
  /** True when more rows matched than are listed. */
  truncated?: boolean;
  /** Wide reports are printed on a landscape page. */
  landscape: boolean;
}

export interface ReportContext {
  generatedAt: Date;
  generatedBy: string;
}

export type ReportFormat = "pdf" | "xlsx";
