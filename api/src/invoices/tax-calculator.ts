export type SupplyType = "INTRA" | "INTER";

export interface TaxLineInput {
  /** Whole units, at least 1. */
  quantity: number;
  /** Paise per unit. */
  unitPrice: number;
  /** One GST slab in percent (for example 18 or 0.25). */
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

export interface TaxTotals {
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  grandTotal: number;
}

export interface TaxResult {
  items: TaxLine[];
  totals: TaxTotals;
}

/** n / d rounded half up, for non-negative integers (BigInt, so large amounts never lose precision). */
const divRound = (n: bigint, d: bigint): bigint => (2n * n + d) / (2n * d);

/** The slab as basis points: 18 -> 1800, 0.25 -> 25. Slabs have at most two decimals. */
const basisPoints = (rate: number): bigint => BigInt(Math.round(rate * 100));

export class TaxOverflowError extends Error {
  constructor() {
    super("amount is too large");
  }
}

const safe = (n: bigint): number => {
  if (n > BigInt(Number.MAX_SAFE_INTEGER)) throw new TaxOverflowError();
  return Number(n);
};

/**
 * The one tax calculator (money in whole paise, half-up rounding, no floating point). The web screen has
 * a copy (web/src/features/invoices/tax-calculator.ts); both are tested against shared/tax-rules.samples.json.
 *
 * Same state: CGST and SGST are each half of the slab, rounded on their own. Other state: IGST at the slab.
 * The invoice total is rounded to a whole rupee; `roundOff` is the (possibly negative) difference.
 */
export function calculateTax(supplyType: SupplyType, lines: TaxLineInput[]): TaxResult {
  const items: TaxLine[] = [];
  let subtotal = 0n;
  let cgst = 0n;
  let sgst = 0n;
  let igst = 0n;

  for (const line of lines) {
    const taxable = BigInt(line.quantity) * BigInt(line.unitPrice);
    const bp = basisPoints(line.gstRate);
    let c = 0n;
    let s = 0n;
    let i = 0n;
    if (supplyType === "INTRA") {
      c = divRound(taxable * bp, 20000n);
      s = c;
    } else {
      i = divRound(taxable * bp, 10000n);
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
  const grand = divRound(raw, 100n) * 100n;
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
