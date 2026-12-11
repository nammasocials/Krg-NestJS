import { Types } from "mongoose";
import { isValidGstin, normalizeGstin, stateCodeOf } from "../customers/gstin";
import { normalizePhone } from "../customers/phone";
import { isStateCode } from "../customers/state-codes";
import { financialYearOf, isRealDate } from "../invoices/fy";
import { isGstRate } from "../products/gst-rates";
import { isHsn } from "../products/hsn";
import { UNITS, type UnitCode } from "../products/units";
import { MAX_BALANCE } from "../stock/movement-rules";
import type { MovementType } from "../stock/movement-rules";
import { USERNAME_PATTERN } from "../users/roles";
import type {
  LegacyCustomer, LegacyInvoice, LegacyInvoiceItem, LegacyProduct, LegacyStockRow, LegacyUser,
} from "./legacy.types";

/** A row that could not be migrated, and why. */
export interface Rejected { table: string; id: string; reason: string }
/** Something that migrated but a person should look at. */
export interface Warning { table: string; id: string; message: string }

export type Mapped<T> = { ok: true; value: T; warnings: string[] } | { ok: false; reason: string };
const ok = <T>(value: T, warnings: string[] = []): Mapped<T> => ({ ok: true, value, warnings });
const fail = <T>(reason: string): Mapped<T> => ({ ok: false, reason });

/** Money in rupees (a decimal from SQL Server) to whole paise. Rounds half up on the decimal text, not on a float. */
export function rupeesToPaise(value: number): number {
  const sign = value < 0 ? -1 : 1;
  const [whole, frac = ""] = Math.abs(value).toFixed(6).split(".");
  const cents = Number(whole) * 100 + Number(frac.slice(0, 2).padEnd(2, "0")) + (Number(frac[2] ?? "0") >= 5 ? 1 : 0);
  return sign * cents;
}

/** A datetime from the export ("2026-02-25T10:15:30.123", India time) as its calendar date and as an instant. */
export function legacyDate(value: string): { date: string; at: Date } | null {
  const date = value.slice(0, 10);
  if (!isRealDate(date)) return null;
  // The old server wrote local India time; shift to UTC (UTC+5:30).
  const at = new Date(new Date(`${value.slice(0, 19)}Z`).getTime() - 5.5 * 3600 * 1000);
  return Number.isNaN(at.getTime()) ? null : { date, at };
}

// ---------------------------------------------------------------- users
export function mapUser(row: LegacyUser) {
  const username = row.Username?.trim();
  if (!username || !USERNAME_PATTERN.test(username)) {
    return fail<never>(`username "${row.Username}" does not fit the new rule (a letter, then 4 to 19 letters or digits)`);
  }
  if (!/^[0-9a-f]{128}$/i.test(row.Password ?? "")) return fail<never>("password is not a SHA-512 hex hash");
  if (row.UserType !== 1 && row.UserType !== 2) return fail<never>(`unknown user type ${row.UserType}`);
  return ok({
    username,
    // A super admin signs in with the license password, so no old hash is kept for them.
    passwordHash: row.UserType === 1 ? "" : `sha512$${row.Password.toLowerCase()}`,
    fullName: row.FullName?.trim() || username,
    role: row.UserType === 1 ? ("SUPER_ADMIN" as const) : ("ADMIN" as const),
    isActive: true,
    legacyId: row.UserCode,
    createdAt: legacyDate(row.CreatedOn)?.at,
  });
}

// ------------------------------------------------------------ customers
/** The old single address text as `{ line, city, pincode }`, best effort; `guessed` marks a poor split. */
export function splitAddress(text: string): { line: string; city: string; pincode: string; guessed: boolean } {
  const clean = text.replace(/\s+/g, " ").trim();
  const pin = /(?:^|[^0-9])([1-9][0-9]{5})(?![0-9])/.exec(clean);
  const pincode = pin?.[1] ?? "000000";
  const withoutPin = (pin ? clean.replace(pin[1]!, "") : clean).replace(/[\s,.\-–]+$/g, "").replace(/^[\s,.\-–]+/g, "");
  const parts = withoutPin.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const city = parts[parts.length - 1]!;
    return { line: parts.slice(0, -1).join(", ").slice(0, 200), city: city.slice(0, 60), pincode, guessed: !pin };
  }
  return { line: (withoutPin || clean).slice(0, 200), city: "Unknown", pincode, guessed: true };
}

export function mapCustomer(row: LegacyCustomer) {
  const warnings: string[] = [];
  const name = row.CustomerName?.trim();
  if (!name || name.length < 2) return fail<never>("name is missing or too short");
  const phone = normalizePhone(row.ContactNo ?? "");
  if (!phone) return fail<never>(`phone "${row.ContactNo}" is not a valid mobile number`);
  let phoneAlt: string | undefined;
  if (row.SecnContactNo?.trim()) {
    phoneAlt = normalizePhone(row.SecnContactNo) ?? undefined;
    if (!phoneAlt) warnings.push(`alternate phone "${row.SecnContactNo}" dropped (not a valid mobile number)`);
  }
  const gstin = normalizeGstin(row.GST ?? "");
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) return fail<never>(`GSTIN "${row.GST}" is malformed`);
  if (!isStateCode(stateCodeOf(gstin))) return fail<never>(`GSTIN "${gstin}" has an unknown state code`);
  if (!isValidGstin(gstin)) warnings.push("GSTIN check character does not match");
  const email = (row.CustomerEmail ?? "").trim().toLowerCase();
  if (!email) return fail<never>("email is missing");
  const address = splitAddress(row.CustomerAddress ?? "");
  if (!address.line) return fail<never>("address is missing");
  if (address.guessed) warnings.push(`address could not be split cleanly ("${row.CustomerAddress}"): please check city and pincode`);
  const created = legacyDate(row.CreatedOn);
  return ok(
    {
      name,
      nameLower: name.toLowerCase(),
      email,
      phone,
      ...(phoneAlt ? { phoneAlt } : {}),
      address: { line: address.line, city: address.city, pincode: address.pincode },
      gstin,
      stateCode: stateCodeOf(gstin),
      isDeleted: false,
      legacyId: row.CustomerCode,
      ...(created ? { createdAt: created.at } : {}),
    },
    warnings,
  );
}

// ------------------------------------------------------------- products
export function mapProduct(row: LegacyProduct) {
  const warnings: string[] = [];
  const name = row.ProductName?.trim();
  if (!name || name.length < 2) return fail<never>("name is missing or too short");
  const unitType = row.UnitType ?? 1;
  if (unitType !== 1 && unitType !== 2) return fail<never>(`unknown unit type ${unitType}`);
  const unit: UnitCode = unitType === 2 ? "PACK" : "PIECE";
  if (row.CentralGstPer !== row.StateGstPer) warnings.push(`central (${row.CentralGstPer}%) and state (${row.StateGstPer}%) GST differ; the sum is used`);
  const gstRate = Math.round((row.CentralGstPer + row.StateGstPer) * 100) / 100;
  if (!isGstRate(gstRate)) return fail<never>(`GST rate ${gstRate}% is not one of the allowed slabs`);
  const hsnCode = (row.HSNCode ?? "").trim();
  if (!isHsn(hsnCode)) return fail<never>(`HSN code "${row.HSNCode}" is not 4, 6 or 8 digits`);
  const unitPrice = rupeesToPaise(row.UnitCost);
  if (!Number.isSafeInteger(unitPrice) || unitPrice < 0) return fail<never>("unit cost is not a valid amount");
  let qty = row.CurrentStock;
  if (!Number.isInteger(qty) || qty < 0 || qty > MAX_BALANCE) {
    warnings.push(`current stock ${row.CurrentStock} is not valid; set to 0`);
    qty = 0;
  }
  const created = legacyDate(row.CreatedOn);
  return ok(
    {
      name,
      nameLower: name.toLowerCase(),
      unit,
      unitPrice,
      hsnCode,
      gstRate,
      stock: { qtyOnHand: qty },
      isActive: !!row.isActive,
      isDeleted: false,
      legacyId: row.ProductCode,
      ...(created ? { createdAt: created.at } : {}),
    },
    warnings,
  );
}

// ---------------------------------------------------------------- stock
export interface MappedMovement {
  legacyProductCode: string;
  type: MovementType;
  quantity: number;
  balanceAfter: number;
  createdAt: Date;
  signMismatch: boolean;
}

/**
 * The stock ledger as movements: In is positive, Out negative (by transaction type, never by the stored
 * sign); the first In of a product is its OPENING; `balanceAfter` is recomputed in time order.
 * A row that would take the balance below zero is rejected (the old trigger did not prevent it).
 */
export function mapStock(rows: LegacyStockRow[]): { movements: MappedMovement[]; rejected: Rejected[] } {
  const rejected: Rejected[] = [];
  const sorted = rows
    .map((r) => ({ r, d: legacyDate(r.CreatedOn) }))
    .filter((x): x is { r: LegacyStockRow; d: { date: string; at: Date } } => {
      if (!x.d) rejected.push({ table: "InvProducts_Stock", id: x.r.StockTnxId, reason: `bad date "${x.r.CreatedOn}"` });
      return !!x.d;
    })
    .sort((a, b) => a.d.at.getTime() - b.d.at.getTime() || a.r.StockTnxId.localeCompare(b.r.StockTnxId));

  const balance = new Map<string, number>();
  const seenIn = new Set<string>();
  const movements: MappedMovement[] = [];
  for (const { r, d } of sorted) {
    if (r.TxnType !== 1 && r.TxnType !== 2) {
      rejected.push({ table: "InvProducts_Stock", id: r.StockTnxId, reason: `unknown transaction type ${r.TxnType}` });
      continue;
    }
    if (!Number.isInteger(r.Quantity) || r.Quantity === 0) {
      rejected.push({ table: "InvProducts_Stock", id: r.StockTnxId, reason: `quantity ${r.Quantity} is not a non-zero whole number` });
      continue;
    }
    const isIn = r.TxnType === 1;
    const quantity = isIn ? Math.abs(r.Quantity) : -Math.abs(r.Quantity);
    const after = (balance.get(r.ProductCode) ?? 0) + quantity;
    if (after < 0 || after > MAX_BALANCE) {
      rejected.push({ table: "InvProducts_Stock", id: r.StockTnxId, reason: `balance would become ${after}` });
      continue;
    }
    balance.set(r.ProductCode, after);
    const type: MovementType = isIn ? (seenIn.has(r.ProductCode) ? "STOCK_IN" : "OPENING") : "SALE";
    if (isIn) seenIn.add(r.ProductCode);
    movements.push({
      legacyProductCode: r.ProductCode,
      type,
      quantity,
      balanceAfter: after,
      createdAt: d.at,
      signMismatch: (r.Quantity > 0) !== isIn,
    });
  }
  return { movements, rejected };
}

// ------------------------------------------------------------- invoices
export interface ProductInfo { name: string; unit: UnitCode; id: Types.ObjectId }
export interface CustomerInfo {
  id: Types.ObjectId;
  name: string; gstin: string; stateCode: string; email: string; phone: string;
  address: { line: string; city: string; pincode: string };
}

export function mapInvoice(
  row: LegacyInvoice,
  items: LegacyInvoiceItem[],
  customer: CustomerInfo | undefined,
  products: Map<string, ProductInfo>,
) {
  const warnings: string[] = [];
  if (!row.InvoiceNo?.trim()) return fail<never>("invoice number is missing");
  if (!customer) return fail<never>(`customer ${row.CustomerCode} was not migrated`);
  if (items.length === 0) return fail<never>("invoice has no lines");
  const created = legacyDate(row.CreatedOn);
  if (!created) return fail<never>(`bad date "${row.CreatedOn}"`);

  const lines = [];
  for (const [i, it] of items.entries()) {
    const product = products.get(it.ProductCode);
    if (!product) warnings.push(`line ${i + 1}: product ${it.ProductCode} was not migrated; kept by name only`);
    if (!Number.isInteger(it.Quantity) || it.Quantity < 1) return fail<never>(`line ${i + 1}: quantity ${it.Quantity} is not valid`);
    const unit = product?.unit ?? "PIECE";
    const taxable = rupeesToPaise(it.Cost);
    const cgst = rupeesToPaise(it.CentralGstAmount);
    const sgst = rupeesToPaise(it.StateGstAmount);
    const total = rupeesToPaise(it.NetProductAmount);
    if (total !== taxable + cgst + sgst) warnings.push(`line ${i + 1}: net amount differs from taxable + tax by ${total - taxable - cgst - sgst} paise`);
    lines.push({
      lineNo: i + 1,
      productId: product?.id ?? new Types.ObjectId(),
      name: product?.name ?? "(unknown product)",
      hsnCode: it.HSNCode,
      unit,
      quantity: it.Quantity,
      stockQuantity: it.Quantity * UNITS[unit].baseQty,
      unitPrice: rupeesToPaise(it.UnitCost),
      taxableAmount: taxable,
      gstRate: Math.round((it.CentralGst + it.StateGst) * 100) / 100,
      cgstRate: it.CentralGst,
      cgstAmount: cgst,
      sgstRate: it.StateGst,
      sgstAmount: sgst,
      igstRate: 0,
      igstAmount: 0,
      lineTotal: total,
    });
  }

  const subtotal = lines.reduce((s, l) => s + l.taxableAmount, 0);
  const cgst = lines.reduce((s, l) => s + l.cgstAmount, 0);
  const sgst = lines.reduce((s, l) => s + l.sgstAmount, 0);
  const grandTotal = rupeesToPaise(row.TotalCost);
  const roundOff = grandTotal - (subtotal + cgst + sgst);
  if (Math.abs(roundOff) > 100) warnings.push(`stored total differs from the sum of its lines by ${roundOff} paise`);

  return ok(
    {
      invoiceNo: row.InvoiceNo.trim(),
      invoiceDate: new Date(`${created.date}T00:00:00.000Z`),
      financialYear: financialYearOf(created.date),
      status: "ISSUED" as const,
      supplyType: "INTRA" as const, // the old system only ever charged CGST + SGST
      customerId: customer.id,
      customer: {
        name: customer.name, gstin: customer.gstin, stateCode: customer.stateCode,
        address: customer.address, email: customer.email, phone: customer.phone,
      },
      items: lines,
      totals: { subtotal, cgst, sgst, igst: 0, roundOff, grandTotal },
      legacyId: row.InvoiceCode,
      createdAt: created.at,
    },
    warnings,
  );
}

/** Highest sequence per financial year among numbers that already look like `PREFIX/2026-27/00012`. */
export function highestSequences(invoiceNos: string[]): Map<string, number> {
  const best = new Map<string, number>();
  for (const no of invoiceNos) {
    const m = /^[A-Z0-9]{2,10}\/([0-9]{4}-[0-9]{2})\/([0-9]+)$/.exec(no);
    if (!m) continue;
    best.set(m[1]!, Math.max(best.get(m[1]!) ?? 0, Number(m[2])));
  }
  return best;
}
