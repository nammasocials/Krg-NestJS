export const REPORT_NAMES = ["sales-summary", "sales-by-customer", "sales-by-product", "customer-ledger", "stock-valuation", "audit-trail"] as const;
export type ReportName = (typeof REPORT_NAMES)[number];

/** `money` is whole paise, `date` is YYYY-MM-DD, `datetime` an ISO instant. Same as the API's `ReportResult`. */
export type ColumnType = "text" | "money" | "int" | "date" | "datetime";
export interface ReportColumn {
  key: string;
  label: string;
  type: ColumnType;
}
export type Cell = string | number | null;
export type ReportRow = Record<string, Cell>;

export interface ReportSection {
  title: string;
  columns: ReportColumn[];
  rows: ReportRow[];
}

export interface ReportResult {
  name: ReportName;
  title: string;
  filters: string[];
  notes: string[];
  columns: ReportColumn[];
  rows: ReportRow[];
  totals?: ReportRow;
  sections?: ReportSection[];
  truncated?: boolean;
  landscape: boolean;
}
