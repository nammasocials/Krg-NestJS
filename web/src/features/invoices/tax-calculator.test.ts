import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { SupplyType } from "./invoice.types";
import { calculateTax, TaxOverflowError, type TaxLineInput, type TaxResult } from "./tax-calculator";

// The same file is read by the API's tests (api/src/invoices/tax-calculator.spec.ts).
const samples = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../../../shared/tax-rules.samples.json", import.meta.url)), "utf8"),
) as {
  cases: { name: string; supplyType: SupplyType; lines: TaxLineInput[]; expected: TaxResult }[];
  overflow: { supplyType: SupplyType; lines: TaxLineInput[] }[];
};

describe("tax calculator against the shared samples (web side)", () => {
  it.each(samples.cases.map((c) => [c.name, c] as const))("%s", (_n, c) => {
    expect(calculateTax(c.supplyType, c.lines)).toEqual(c.expected);
  });
  it.each(samples.overflow.map((c, i) => [i, c] as const))("overflow %s is refused", (_i, c) => {
    expect(() => calculateTax(c.supplyType, c.lines)).toThrow(TaxOverflowError);
  });
  it("no lines gives zero totals", () => {
    expect(calculateTax("INTRA", []).totals).toEqual({ subtotal: 0, cgst: 0, sgst: 0, igst: 0, roundOff: 0, grandTotal: 0 });
  });
});
