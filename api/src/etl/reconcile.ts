import { calculateTax } from "../invoices/tax-calculator";
import { rupeesToPaise, legacyDate, type MappedMovement, type Rejected, type Warning } from "./transform";
import type { LegacyData } from "./legacy.types";

export interface MigratedInvoice {
  invoiceNo: string;
  customerName: string;
  items: { quantity: number; unitPrice: number; gstRate: number }[];
  totals: { subtotal: number; cgst: number; sgst: number; grandTotal: number };
  legacyId: string;
}

export interface Plan {
  customers: number;
  products: { legacyId: string; name: string; qtyOnHand: number }[];
  movements: MappedMovement[];
  invoices: MigratedInvoice[];
  users: number;
}

export interface Report {
  dryRun: boolean;
  counts: Record<string, { legacy: number; migrated: number; rejected: number; written?: number }>;
  rejected: Rejected[];
  warnings: Warning[];
  revenueByMonth: { month: string; legacy: number; migrated: number; match: boolean }[];
  stockMismatches: { product: string; currentStock: number; ledgerSum: number }[];
  stockSignMismatches: number;
  taxDifferences: { invoiceNo: string; field: string; stored: number; recomputed: number }[];
  ok: boolean;
}

const month = (iso: string) => iso.slice(0, 7);

/** Compares what the old database held with what is being (or was) migrated. Pure: no database access. */
export function reconcile(legacy: LegacyData, plan: Plan, rejected: Rejected[], warnings: Warning[], dryRun: boolean): Report {
  const rej = (table: string) => rejected.filter((r) => r.table === table).length;

  const legacyRevenue = new Map<string, number>();
  for (const inv of legacy.invoices) {
    const d = legacyDate(inv.CreatedOn);
    const key = d ? month(d.date) : "unknown";
    legacyRevenue.set(key, (legacyRevenue.get(key) ?? 0) + rupeesToPaise(inv.TotalCost));
  }
  const legacyByCode = new Map(legacy.invoices.map((i) => [i.InvoiceCode, i]));
  const migratedRevenue = new Map<string, number>();
  for (const inv of plan.invoices) {
    const src = legacyByCode.get(inv.legacyId);
    const d = src ? legacyDate(src.CreatedOn) : null;
    const key = d ? month(d.date) : "unknown";
    migratedRevenue.set(key, (migratedRevenue.get(key) ?? 0) + inv.totals.grandTotal);
  }
  const months = [...new Set([...legacyRevenue.keys(), ...migratedRevenue.keys()])].sort();
  const revenueByMonth = months.map((m) => {
    const a = legacyRevenue.get(m) ?? 0;
    const b = migratedRevenue.get(m) ?? 0;
    return { month: m, legacy: a, migrated: b, match: a === b };
  });

  const ledger = new Map<string, number>();
  for (const m of plan.movements) ledger.set(m.legacyProductCode, (ledger.get(m.legacyProductCode) ?? 0) + m.quantity);
  const stockMismatches = plan.products
    .filter((p) => (ledger.get(p.legacyId) ?? 0) !== p.qtyOnHand)
    .map((p) => ({ product: p.name, currentStock: p.qtyOnHand, ledgerSum: ledger.get(p.legacyId) ?? 0 }));

  const taxDifferences: Report["taxDifferences"] = [];
  for (const inv of plan.invoices) {
    const calc = calculateTax("INTRA", inv.items).totals;
    const tolerance = inv.items.length * 2; // each CGST/SGST part may differ by a paise in rounding
    const checks: [string, number, number][] = [
      ["subtotal", inv.totals.subtotal, calc.subtotal],
      ["tax", inv.totals.cgst + inv.totals.sgst, calc.cgst + calc.sgst],
    ];
    for (const [field, stored, recomputed] of checks) {
      if (Math.abs(stored - recomputed) > tolerance) taxDifferences.push({ invoiceNo: inv.invoiceNo, field, stored, recomputed });
    }
  }

  const counts: Report["counts"] = {
    InvUser: { legacy: legacy.users.length, migrated: plan.users, rejected: rej("InvUser") },
    InvCustomers: { legacy: legacy.customers.length, migrated: plan.customers, rejected: rej("InvCustomers") },
    InvProducts: { legacy: legacy.products.length, migrated: plan.products.length, rejected: rej("InvProducts") },
    InvProducts_Stock: { legacy: legacy.stock.length, migrated: plan.movements.length, rejected: rej("InvProducts_Stock") },
    InvInvoice: { legacy: legacy.invoices.length, migrated: plan.invoices.length, rejected: rej("InvInvoice") },
  };
  const countsAdd = Object.values(counts).every((c) => c.legacy === c.migrated + c.rejected);

  return {
    dryRun,
    counts,
    rejected,
    warnings,
    revenueByMonth,
    stockMismatches,
    stockSignMismatches: plan.movements.filter((m) => m.signMismatch).length,
    taxDifferences,
    ok:
      rejected.length === 0 &&
      countsAdd &&
      revenueByMonth.every((m) => m.match) &&
      stockMismatches.length === 0 &&
      taxDifferences.length === 0,
  };
}
