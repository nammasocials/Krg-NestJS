import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { type Model, Types } from "mongoose";
import { Customer } from "../customers/customer.schema";
import { FileAsset } from "../files/file-asset.schema";
import { sniffImage } from "../files/image-sniff";
import { StorageService } from "../files/storage.service";
import { Invoice, InvoiceCounter } from "../invoices/invoice.schema";
import { Product } from "../products/product.schema";
import { StockMovement } from "../stock/stock-movement.schema";
import { User } from "../users/user.schema";
import type { LegacyData } from "./legacy.types";
import { reconcile, type Plan, type Report } from "./reconcile";
import {
  highestSequences, mapCustomer, mapInvoice, mapProduct, mapStock, mapUser,
  type CustomerInfo, type ProductInfo, type Rejected, type Warning,
} from "./transform";

export interface ImportOptions {
  /** Work everything out and report, but write nothing. */
  dryRun: boolean;
}

export class ImportRefusedError extends Error {}

const blob = (b64?: string | null): Buffer | null => (b64 ? Buffer.from(b64, "base64") : null);

/**
 * Loads an export of the old database (`LegacyData`) into an empty MongoDB: maps and checks every row,
 * writes what is valid, and returns a reconciliation report of what was rejected and what does not add up.
 */
@Injectable()
export class ImportService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Customer.name) private readonly customers: Model<Customer>,
    @InjectModel(Product.name) private readonly products: Model<Product>,
    @InjectModel(StockMovement.name) private readonly movements: Model<StockMovement>,
    @InjectModel(Invoice.name) private readonly invoices: Model<Invoice>,
    @InjectModel(InvoiceCounter.name) private readonly counters: Model<InvoiceCounter>,
    @InjectModel(FileAsset.name) private readonly assets: Model<FileAsset>,
    private readonly storage: StorageService,
  ) {}

  async run(legacy: LegacyData, options: ImportOptions): Promise<Report> {
    if (!options.dryRun) {
      const busy = (await this.customers.estimatedDocumentCount()) + (await this.products.estimatedDocumentCount()) + (await this.invoices.estimatedDocumentCount());
      if (busy > 0) throw new ImportRefusedError("The database already has customers, products or invoices. The import only runs into an empty database.");
    }

    const rejected: Rejected[] = [];
    const warnings: Warning[] = [];
    const warn = (table: string, id: string, list: string[]) => list.forEach((message) => warnings.push({ table, id, message }));

    // ---- users
    const userDocs: Record<string, unknown>[] = [];
    const userIds = new Map<string, Types.ObjectId>();
    const seenNames = new Set<string>();
    for (const row of legacy.users) {
      const m = mapUser(row);
      if (!m.ok) { rejected.push({ table: "InvUser", id: row.UserCode, reason: m.reason }); continue; }
      const key = m.value.username.toLowerCase();
      if (seenNames.has(key)) { rejected.push({ table: "InvUser", id: row.UserCode, reason: `username "${m.value.username}" is used twice` }); continue; }
      seenNames.add(key);
      const _id = new Types.ObjectId();
      userIds.set(row.UserCode, _id);
      userDocs.push({ _id, ...m.value });
    }
    if (!options.dryRun) {
      const existing = new Set((await this.users.find({}, { username: 1 }).lean()).map((u) => u.username.toLowerCase()));
      for (let i = userDocs.length - 1; i >= 0; i--) {
        const name = String(userDocs[i]!.username);
        if (existing.has(name.toLowerCase())) {
          warn("InvUser", String(userDocs[i]!.legacyId), [`"${name}" already exists in the new system; kept as it is`]);
          userDocs.splice(i, 1);
        }
      }
    }

    // ---- customers
    const customerDocs: Record<string, unknown>[] = [];
    const customerInfo = new Map<string, CustomerInfo>();
    const customerFiles = new Map<string, { b64: string }>();
    const gstinOwner = new Map<string, string>();
    for (const row of legacy.customers) {
      const m = mapCustomer(row);
      if (!m.ok) { rejected.push({ table: "InvCustomers", id: row.CustomerCode, reason: m.reason }); continue; }
      warn("InvCustomers", row.CustomerCode, m.warnings);
      const _id = new Types.ObjectId();
      const doc: Record<string, unknown> = { _id, ...m.value, ...(userIds.get(row.CreatedBy ?? "") ? { createdBy: userIds.get(row.CreatedBy!) } : {}) };
      const owner = gstinOwner.get(m.value.gstin);
      if (owner) {
        // The unique GSTIN index only covers customers that are not deleted: keep the old row for its invoices, but hidden.
        doc.isDeleted = true;
        doc.deletedAt = new Date();
        warn("InvCustomers", row.CustomerCode, [`GSTIN ${m.value.gstin} is already used by ${owner}; this one is imported as deleted`]);
      } else gstinOwner.set(m.value.gstin, m.value.name);
      customerDocs.push(doc);
      customerInfo.set(row.CustomerCode, { id: _id, name: m.value.name, gstin: m.value.gstin, stateCode: m.value.stateCode, email: m.value.email, phone: m.value.phone, address: m.value.address });
      if (row.CustomerLogo) customerFiles.set(String(_id), { b64: row.CustomerLogo });
    }

    // ---- products
    const productDocs: Record<string, unknown>[] = [];
    const productInfo = new Map<string, ProductInfo>();
    const productFiles = new Map<string, { b64: string }>();
    const nameOwner = new Set<string>();
    for (const row of legacy.products) {
      const m = mapProduct(row);
      if (!m.ok) { rejected.push({ table: "InvProducts", id: row.ProductCode, reason: m.reason }); continue; }
      warn("InvProducts", row.ProductCode, m.warnings);
      const _id = new Types.ObjectId();
      const doc: Record<string, unknown> = { _id, ...m.value, ...(userIds.get(row.CreatedBy ?? "") ? { createdBy: userIds.get(row.CreatedBy!) } : {}) };
      if (nameOwner.has(m.value.nameLower)) {
        doc.isDeleted = true;
        doc.isActive = false;
        doc.deletedAt = new Date();
        warn("InvProducts", row.ProductCode, [`name "${m.value.name}" is used twice; this one is imported as deleted`]);
      } else nameOwner.add(m.value.nameLower);
      productDocs.push(doc);
      productInfo.set(row.ProductCode, { id: _id, name: m.value.name, unit: m.value.unit });
      if (row.ProductLogo) productFiles.set(String(_id), { b64: row.ProductLogo });
    }

    // ---- stock ledger (only for products that were migrated)
    const known = legacy.stock.filter((r) => {
      const ok = productInfo.has(r.ProductCode);
      if (!ok) rejected.push({ table: "InvProducts_Stock", id: r.StockTnxId, reason: `product ${r.ProductCode} was not migrated` });
      return ok;
    });
    const stock = mapStock(known);
    rejected.push(...stock.rejected);

    // ---- invoices
    const itemsByInvoice = new Map<string, typeof legacy.invoiceItems>();
    for (const it of legacy.invoiceItems) itemsByInvoice.set(it.InvoiceCode, [...(itemsByInvoice.get(it.InvoiceCode) ?? []), it]);
    const invoiceDocs: Record<string, unknown>[] = [];
    const invoiceFiles = new Map<string, { b64: string }>();
    const migratedInvoices: Plan["invoices"] = [];
    const seenNos = new Set<string>();
    for (const row of legacy.invoices) {
      const m = mapInvoice(row, itemsByInvoice.get(row.InvoiceCode) ?? [], customerInfo.get(row.CustomerCode), productInfo);
      if (!m.ok) { rejected.push({ table: "InvInvoice", id: row.InvoiceNo || row.InvoiceCode, reason: m.reason }); continue; }
      if (seenNos.has(m.value.invoiceNo)) { rejected.push({ table: "InvInvoice", id: m.value.invoiceNo, reason: "invoice number is used twice" }); continue; }
      seenNos.add(m.value.invoiceNo);
      warn("InvInvoice", m.value.invoiceNo, m.warnings);
      const _id = new Types.ObjectId();
      invoiceDocs.push({ _id, ...m.value, ...(userIds.get(row.CreatedBy ?? "") ? { createdBy: userIds.get(row.CreatedBy!) } : {}) });
      if (row.EWayBillLogo) invoiceFiles.set(String(_id), { b64: row.EWayBillLogo });
      migratedInvoices.push({
        invoiceNo: m.value.invoiceNo,
        customerName: m.value.customer.name,
        items: m.value.items.map((i) => ({ quantity: i.quantity, unitPrice: i.unitPrice, gstRate: i.gstRate })),
        totals: m.value.totals,
        legacyId: row.InvoiceCode,
      });
    }

    const plan: Plan = {
      users: userDocs.length,
      customers: customerDocs.length,
      products: productDocs.map((p) => ({ legacyId: String(p.legacyId), name: String(p.name), qtyOnHand: (p.stock as { qtyOnHand: number }).qtyOnHand })),
      movements: stock.movements,
      invoices: migratedInvoices,
    };
    const report = reconcile(legacy, plan, rejected, warnings, options.dryRun);
    if (options.dryRun) return report;

    // ---- write
    const idOfProduct = new Map([...productInfo].map(([code, p]) => [code, p.id]));
    const withFiles = async (docs: Record<string, unknown>[], files: Map<string, { b64: string }>, folder: string, field: string) => {
      for (const doc of docs) {
        const file = files.get(String(doc._id));
        const bytes = file ? blob(file.b64) : null;
        const kind = bytes ? sniffImage(bytes) : null;
        if (!file || !bytes || !kind) {
          if (file) warnings.push({ table: folder, id: String(doc._id), message: `${field} is not a JPEG, PNG or WebP image; skipped` });
          continue;
        }
        const stored = await this.storage.save(folder, bytes, kind.ext);
        const asset = await this.assets.create({ ...stored, mime: kind.mime, status: "ATTACHED" });
        doc[field] = { fileId: asset._id, mime: kind.mime, size: stored.size };
      }
    };
    await withFiles(customerDocs, customerFiles, "customers", "logo");
    await withFiles(productDocs, productFiles, "products", "image");
    await withFiles(invoiceDocs, invoiceFiles, "invoices", "ewayBill");

    const written: Record<string, number> = {};
    const insert = async <T>(name: string, model: Model<T>, docs: Record<string, unknown>[]) => {
      const valid: Record<string, unknown>[] = [];
      for (const doc of docs) {
        try {
          await new model(doc).validate();
          valid.push(doc);
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err);
          report.rejected.push({ table: name, id: String(doc.legacyId ?? doc._id), reason: `rejected by the schema: ${reason}` });
          report.ok = false;
        }
      }
      if (valid.length > 0) await model.insertMany(valid, { ordered: true });
      written[name] = valid.length;
    };
    await insert("InvUser", this.users, userDocs);
    await insert("InvCustomers", this.customers, customerDocs);
    await insert("InvProducts", this.products, productDocs);
    await insert("InvInvoice", this.invoices, invoiceDocs);
    await insert(
      "InvProducts_Stock",
      this.movements,
      stock.movements.map((m) => ({
        productId: idOfProduct.get(m.legacyProductCode),
        type: m.type,
        quantity: m.quantity,
        balanceAfter: m.balanceAfter,
        createdAt: m.createdAt,
        note: "Migrated from the old system",
      })),
    );

    for (const [fy, lastNo] of highestSequences(migratedInvoices.map((i) => i.invoiceNo))) {
      await this.counters.updateOne({ _id: fy }, { $max: { lastNo } }, { upsert: true });
    }

    for (const [name, count] of Object.entries(written)) {
      const c = report.counts[name];
      if (c) c.written = count;
      if (c && c.written !== c.migrated) report.ok = false;
    }
    return report;
  }
}
