import { formatDateTimeIst, inr } from "../common/pdf/pdf-kit";
import { longDate } from "./report-periods";
import type { Cell, ReportColumn } from "./report.types";

export interface BusinessHeader {
  name: string;
  address: string;
  gstin: string;
}

/** Dates keep their words together (no-break spaces), so a narrow column never splits "12 Dec 2026" over three lines. */
const keepTogether = (text: string) => text.replace(/ /g, "\u00a0");

/** A cell as printed: money with Indian grouping, dates as "12 Dec 2026". */
export function formatCell(column: ReportColumn, value: Cell | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  switch (column.type) {
    case "money":
      return typeof value === "number" ? inr(value) : String(value);
    case "int":
      return typeof value === "number" ? value.toLocaleString("en-IN") : String(value);
    case "date":
      return keepTogether(longDate(String(value)));
    case "datetime":
      return keepTogether(formatDateTimeIst(new Date(String(value))));
    default:
      return String(value);
  }
}

export const isNumeric = (column: ReportColumn) => column.type === "money" || column.type === "int";

/**
 * Text that a spreadsheet could read as a formula starts with `= + - @` (or a tab / carriage return).
 * A single quote in front makes it plain text.
 */
export function guardFormula(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}
