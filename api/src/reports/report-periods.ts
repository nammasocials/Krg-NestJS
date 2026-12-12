import { BadRequestException } from "@nestjs/common";
import { financialYearStart, isRealDate, todayIst } from "../invoices/fy";

export const GROUP_BYS = ["day", "week", "month", "year"] as const;
export type GroupBy = (typeof GROUP_BYS)[number];

/** The longest period a report may cover. */
export const MAX_RANGE_DAYS = 366 * 5;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_MS = 86_400_000;

const utc = (date: string) => new Date(`${date}T00:00:00.000Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** "2026-12-07" -> "07 Dec 2026". */
export function longDate(date: string): string {
  return `${date.slice(8, 10)} ${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
}

export interface DateRange {
  from: string;
  to: string;
}

/**
 * The period of a report. Missing dates default to the current financial year up to today.
 * Throws a 400 for a date that does not exist, `from` after `to`, or a period longer than five years.
 */
export function resolveRange(from?: string, to?: string, today: string = todayIst()): DateRange {
  const range = { from: from ?? financialYearStart(today), to: to ?? today };
  for (const [field, value] of Object.entries(range)) {
    if (!isRealDate(value)) throw new BadRequestException([`${field} must be a real calendar date`]);
  }
  if (range.from > range.to) throw new BadRequestException(["from cannot be after to"]);
  if ((utc(range.to).getTime() - utc(range.from).getTime()) / DAY_MS > MAX_RANGE_DAYS) {
    throw new BadRequestException(["the period can be at most 5 years"]);
  }
  return range;
}

/** The start of the week (Monday) that contains a YYYY-MM-DD date. */
export function weekStart(date: string): string {
  const d = utc(date);
  const sinceMonday = (d.getUTCDay() + 6) % 7;
  return iso(new Date(d.getTime() - sinceMonday * DAY_MS));
}

/** The period a day belongs to: a sortable `key` and the text shown to people. */
export function bucketOf(date: string, groupBy: GroupBy): { key: string; label: string } {
  switch (groupBy) {
    case "day":
      return { key: date, label: longDate(date) };
    case "week": {
      const start = weekStart(date);
      const end = iso(new Date(utc(start).getTime() + 6 * DAY_MS));
      return { key: start, label: `${longDate(start)} to ${longDate(end)}` };
    }
    case "month":
      return { key: date.slice(0, 7), label: `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}` };
    case "year":
      return { key: date.slice(0, 4), label: date.slice(0, 4) };
  }
}

/** Stored invoice dates are UTC midnight of the India date; these are the inclusive bounds of a period. */
export const rangeBounds = (r: DateRange) => ({ $gte: utc(r.from), $lte: utc(r.to) });

/** The instants (India midnight to India midnight) that cover whole India days, for time-stamped rows. */
export function istInstantBounds(r: DateRange): { $gte: Date; $lt: Date } {
  const start = new Date(`${r.from}T00:00:00.000+05:30`);
  const end = new Date(`${iso(new Date(utc(r.to).getTime() + DAY_MS))}T00:00:00.000+05:30`);
  return { $gte: start, $lt: end };
}

export const periodText = (r: DateRange) => `Period: ${longDate(r.from)} to ${longDate(r.to)}`;

/** A name that is safe in a download file name. */
export const safeFilePart = (text: string) => text.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "report";
