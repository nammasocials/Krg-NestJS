const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Today's date in India as YYYY-MM-DD. */
export function todayIst(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Financial year (April to March) of a YYYY-MM-DD date: "2026-27". */
export function financialYearOf(date: string): string {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const start = month >= 4 ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/** First day (YYYY-MM-DD) of the financial year that contains `date`. */
export function financialYearStart(date: string): string {
  return `${financialYearOf(date).slice(0, 4)}-04-01`;
}

/** True for a real calendar date written as YYYY-MM-DD. */
export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** The stored form of an invoice date: UTC midnight of that (India) calendar date. */
export const dateToStored = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
