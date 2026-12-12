import { getPack } from "@/lib/pack-config";
import type { InvoiceStatus, SupplyType } from "./invoice.types";

const DATE = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** The invoice date is stored as UTC midnight of the India date, so it is shown in UTC: "9 Nov 2026". */
export function formatInvoiceDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : DATE.format(d);
}

export const statusLabel = (s: InvoiceStatus): string => (s === "ISSUED" ? "Issued" : "Cancelled");
export const supplyLabel = (s: SupplyType): string => (s === "INTRA" ? "Same state (CGST + SGST)" : "Other state (IGST)");

/** Today's date in India as YYYY-MM-DD. */
export function todayIst(now: Date = new Date()): string {
  return new Date(now.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** First day of the financial year (April to March) containing the date. */
export function financialYearStart(date: string): string {
  const year = Number(date.slice(0, 4));
  return `${Number(date.slice(5, 7)) >= 4 ? year : year - 1}-04-01`;
}

export const piecesPerUnit = (unit: "PIECE" | "PACK"): number => (unit === "PACK" ? getPack().size : 1);
