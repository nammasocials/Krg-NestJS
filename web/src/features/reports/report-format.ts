import { formatRupees } from "@/features/products/format";
import type { Cell, ReportColumn } from "./report.types";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const INTS = new Intl.NumberFormat("en-IN");
const IST_PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "2026-12-12" becomes "12 Dec 2026". */
export const formatReportDate = (date: string): string => `${date.slice(8, 10)} ${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

/** "2026-12-12T08:35:00.000Z" becomes "12 Dec 2026, 14:05" (India time). */
export function formatReportDateTime(iso: string): string {
  const parts = Object.fromEntries(IST_PARTS.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute}`;
}

/** A cell as shown on screen. */
export function formatReportCell(column: ReportColumn, value: Cell | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  switch (column.type) {
    case "money":
      return typeof value === "number" ? formatRupees(value) : String(value);
    case "int":
      return typeof value === "number" ? INTS.format(value) : String(value);
    case "date":
      return formatReportDate(String(value));
    case "datetime":
      return formatReportDateTime(String(value));
    default:
      return String(value);
  }
}

export const isNumericColumn = (c: ReportColumn) => c.type === "money" || c.type === "int";
