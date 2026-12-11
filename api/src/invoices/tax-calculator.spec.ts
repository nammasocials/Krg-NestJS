import { readFileSync } from "node:fs";
import path from "node:path";
import { calculateTax, type SupplyType, type TaxLineInput, type TaxResult, TaxOverflowError } from "./tax-calculator";

const samples = JSON.parse(readFileSync(path.resolve(__dirname, "../../../shared/tax-rules.samples.json"), "utf8")) as {
  cases: { name: string; supplyType: SupplyType; lines: TaxLineInput[]; expected: TaxResult }[];
  overflow: { supplyType: SupplyType; lines: TaxLineInput[] }[];
};

describe("tax calculator against the shared samples", () => {
  it.each(samples.cases.map((c) => [c.name, c] as const))("%s", (_n, c) => {
    expect(calculateTax(c.supplyType, c.lines)).toEqual(c.expected);
  });
  it.each(samples.overflow.map((c, i) => [i, c] as const))("overflow %s is refused", (_i, c) => {
    expect(() => calculateTax(c.supplyType, c.lines)).toThrow(TaxOverflowError);
  });
});

describe("tax calculator invariants", () => {
  const lines: TaxLineInput[] = [
    { quantity: 3, unitPrice: 3333, gstRate: 12 },
    { quantity: 7, unitPrice: 4567, gstRate: 28 },
    { quantity: 1, unitPrice: 999, gstRate: 3 },
  ];
  it.each<SupplyType>(["INTRA", "INTER"])("%s: totals are the sum of the lines and the grand total is whole rupees", (t) => {
    const r = calculateTax(t, lines);
    expect(r.totals.subtotal).toBe(r.items.reduce((s, i) => s + i.taxableAmount, 0));
    expect(r.totals.cgst).toBe(r.items.reduce((s, i) => s + i.cgstAmount, 0));
    expect(r.totals.igst).toBe(r.items.reduce((s, i) => s + i.igstAmount, 0));
    expect(r.totals.grandTotal).toBe(r.totals.subtotal + r.totals.cgst + r.totals.sgst + r.totals.igst + r.totals.roundOff);
    expect(r.totals.grandTotal % 100).toBe(0);
    expect(Math.abs(r.totals.roundOff)).toBeLessThanOrEqual(50);
  });
  it("INTRA never has IGST and INTER never has CGST/SGST", () => {
    expect(calculateTax("INTRA", lines).totals.igst).toBe(0);
    const inter = calculateTax("INTER", lines).totals;
    expect(inter.cgst + inter.sgst).toBe(0);
  });
});
