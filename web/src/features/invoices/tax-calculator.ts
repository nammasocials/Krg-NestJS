import type { InvoiceTotals, SupplyType } from "./invoice.types";

export interface TaxLineInput {
  quantity: number;
  /** Paise per unit. */
  unitPrice: number;
  gstRate: number;
}

export interface TaxLine {
  taxableAmount: number;
  gstRate: number;
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  lineTotal: number;
}

export interface TaxResult {
  items: TaxLine[];
  totals: InvoiceTotals;
}

// BigInt values are built with BigInt(): the project targets ES2017, where 2n literals are not allowed.
const B = (n: number): bigint => BigInt(n);
const divRound = (n: bigint, d: bigint): bigint => (B(2) * n + d) / (B(2) * d);
const basisPoints = (rate: number): bigint => B(Math.round(rate * 100));

/** Thrown when an amount does not fit in a safe whole number. */
export class TaxOverflowError extends Error {}

const safe = (n: bigint): number => {
  if (n > B(Number.MAX_SAFE_INTEGER)) throw new TaxOverflowError("amount is too large");
  return Number(n);
};

/**
 * A copy of the API's calculator (api/src/invoices/tax-calculator.ts). Both are tested against
 * shared/tax-rules.samples.json, so the amounts shown while typing are the ones the API will save.
 */
export function calculateTax(supplyType: SupplyType, lines: TaxLineInput[]): TaxResult {
  const zero = B(0);
  const items: TaxLine[] = [];
  let subtotal = zero;
  let cgst = zero;
  let sgst = zero;
  let igst = zero;

  for (const line of lines) {
    const taxable = B(line.quantity) * B(line.unitPrice);
    const bp = basisPoints(line.gstRate);
    let c = zero;
    let s = zero;
    let i = zero;
    if (supplyType === "INTRA") {
      c = divRound(taxable * bp, B(20000));
      s = c;
    } else {
      i = divRound(taxable * bp, B(10000));
    }
    const half = supplyType === "INTRA" ? line.gstRate / 2 : 0;
    items.push({
      taxableAmount: safe(taxable),
      gstRate: line.gstRate,
      cgstRate: half,
      cgstAmount: safe(c),
      sgstRate: half,
      sgstAmount: safe(s),
      igstRate: supplyType === "INTER" ? line.gstRate : 0,
      igstAmount: safe(i),
      lineTotal: safe(taxable + c + s + i),
    });
    subtotal += taxable;
    cgst += c;
    sgst += s;
    igst += i;
  }

  const raw = subtotal + cgst + sgst + igst;
  const grand = divRound(raw, B(100)) * B(100);
  return {
    items,
    totals: {
      subtotal: safe(subtotal),
      cgst: safe(cgst),
      sgst: safe(sgst),
      igst: safe(igst),
      roundOff: Number(grand - raw),
      grandTotal: safe(grand),
    },
  };
}
