import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const UPLOAD_DIR = mkdtempSync(path.join(tmpdir(), "krg-etl-"));
process.env.NODE_ENV = "test";
process.env.DB_MODE = "mock";
process.env.MOCK_DB_PATH = "";
process.env.JWT_ACCESS_SECRET = "t".repeat(40);
process.env.ARGON2_MEMORY_KIB = "1024";
process.env.ARGON2_TIME_COST = "1";
process.env.SEED_ADMIN_USERNAME = "admin";
process.env.SEED_ADMIN_PASSWORD = "AdminPass#1";
process.env.UPLOAD_DIR = UPLOAD_DIR;

import { INestApplication } from "@nestjs/common";
import { getConnectionToken } from "@nestjs/mongoose";
import { Test } from "@nestjs/testing";
import { rm, writeFile } from "node:fs/promises";
import type { Connection } from "mongoose";
import request from "supertest";
import { AppModule } from "../app.module";
import { configureApp } from "../app.setup";
import { PasswordService } from "../auth/password.service";
import { EtlModule } from "./etl.module";
import { ImportRefusedError, ImportService } from "./import.service";
import { LEGACY_FILES, type LegacyData } from "./legacy.types";
import { readExport } from "./read-export";

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("logo")]);

const data = (): LegacyData => ({
  users: [
    { UserCode: "u1", Username: "Anand", Password: PasswordService.legacyHash("Secret#123").slice("sha512$".length), FullName: "Krg Admin", UserType: 2, CreatedOn: "2026-01-01T10:00:00" },
    { UserCode: "u2", Username: "x", Password: "bad", FullName: "Bad", UserType: 2, CreatedOn: "2026-01-01T10:00:00" },
  ],
  customers: [
    { CustomerCode: "c1", CustomerName: "Alpha Co", CustomerEmail: "a@x.com", ContactNo: "9876543210", CustomerAddress: "1 Road, Mysuru 570001", GST: "29AAPFU0939F1ZR", CustomerLogo: png.toString("base64"), CustomerLogoMime: "image/png", CreatedOn: "2026-01-05T10:00:00", CreatedBy: "u1" },
    { CustomerCode: "c2", CustomerName: "Alpha Again", CustomerEmail: "b@x.com", ContactNo: "9876543211", CustomerAddress: "2 Road, Hubli 580001", GST: "29AAPFU0939F1ZR", CreatedOn: "2026-01-06T10:00:00" },
    { CustomerCode: "c3", CustomerName: "No Phone", CustomerEmail: "c@x.com", ContactNo: "1", CustomerAddress: "3 Road, Pune 411001", GST: "27AAPFU0939F1ZV", CreatedOn: "2026-01-07T10:00:00" },
  ],
  products: [
    { ProductCode: "p1", ProductName: "Rice", UnitType: 2, UnitCost: 1250.5, HSNCode: "10063020", CentralGstPer: 2.5, StateGstPer: 2.5, CurrentStock: 8, isActive: true, CreatedOn: "2026-01-02T10:00:00" },
    { ProductCode: "p2", ProductName: "Pen", UnitType: 1, UnitCost: 10, HSNCode: "9608", CentralGstPer: 9, StateGstPer: 9, CurrentStock: 5, isActive: true, CreatedOn: "2026-01-02T10:00:00" },
  ],
  stock: [
    { StockTnxId: "s1", ProductCode: "p1", Quantity: 100, TxnType: 1, CreatedOn: "2026-01-02T10:00:00" },
    { StockTnxId: "s2", ProductCode: "p1", Quantity: 20, TxnType: 2, CreatedOn: "2026-02-01T10:00:00" },
    { StockTnxId: "s3", ProductCode: "p2", Quantity: 5, TxnType: 1, CreatedOn: "2026-01-02T10:00:00" },
  ],
  invoices: [
    { InvoiceCode: "i1", InvoiceNo: "INV-001", CustomerCode: "c1", TotalCost: 2626.06, CreatedOn: "2026-02-01T10:00:00", EWayBillLogo: png.toString("base64"), isEwayBillAvailable: true },
    { InvoiceCode: "i2", InvoiceNo: "KRG/2025-26/00007", CustomerCode: "c1", TotalCost: 11.8, CreatedOn: "2026-02-02T10:00:00" },
    { InvoiceCode: "i3", InvoiceNo: "INV-003", CustomerCode: "c3", TotalCost: 5, CreatedOn: "2026-02-03T10:00:00" },
  ],
  invoiceItems: [
    { ItemCode: "x1", InvoiceCode: "i1", ProductCode: "p1", UnitCost: 1250.5, Quantity: 2, Cost: 2501, HSNCode: "10063020", CentralGst: 2.5, CentralGstAmount: 62.53, StateGst: 2.5, StateGstAmount: 62.53, NetProductAmount: 2626.06 },
    { ItemCode: "x2", InvoiceCode: "i2", ProductCode: "p2", UnitCost: 10, Quantity: 1, Cost: 10, HSNCode: "9608", CentralGst: 9, CentralGstAmount: 0.9, StateGst: 9, StateGstAmount: 0.9, NetProductAmount: 11.8 },
    { ItemCode: "x3", InvoiceCode: "i3", ProductCode: "p1", UnitCost: 1, Quantity: 1, Cost: 1, HSNCode: "10063020", CentralGst: 2.5, CentralGstAmount: 0.03, StateGst: 2.5, StateGstAmount: 0.03, NetProductAmount: 1.06 },
  ],
});

describe("legacy import (mock database)", () => {
  let app: INestApplication;
  let connection: Connection;
  let importer: ImportService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule, EtlModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    connection = app.get<Connection>(getConnectionToken());
    importer = app.get(ImportService);
  }, 300_000);

  afterAll(async () => {
    await app.close();
    await rm(UPLOAD_DIR, { recursive: true, force: true });
  }, 60_000);

  const wipe = async () => {
    for (const n of ["customers", "products", "invoices", "invoiceCounters", "stockMovements", "fileAssets"]) await connection.collection(n).deleteMany({});
    await connection.collection("users").deleteMany({ username: { $ne: "admin" } });
  };
  afterEach(wipe);

  it("a dry run writes nothing but reports everything", async () => {
    const report = await importer.run(data(), { dryRun: true });
    expect(report.dryRun).toBe(true);
    expect(await connection.collection("customers").countDocuments()).toBe(0);
    expect(report.counts.InvCustomers).toEqual({ legacy: 3, migrated: 2, rejected: 1 });
    expect(report.counts.InvInvoice).toMatchObject({ legacy: 3, rejected: 1 }); // i3: its customer (bad phone) was not migrated
    expect(report.rejected.map((r) => r.table).sort()).toEqual(["InvCustomers", "InvInvoice", "InvUser"]);
    expect(report.ok).toBe(false);
  });

  it("imports valid rows, keeps legacy numbers, links files, sets counters, and the migrated user can log in", async () => {
    const report = await importer.run(data(), { dryRun: false });
    expect(report.counts.InvUser).toMatchObject({ migrated: 1, written: 1 });
    expect(report.counts.InvCustomers).toMatchObject({ migrated: 2, written: 2 });
    expect(report.counts.InvProducts).toMatchObject({ migrated: 2, written: 2 });
    expect(report.counts.InvProducts_Stock).toMatchObject({ migrated: 3, written: 3 });
    expect(report.counts.InvInvoice).toMatchObject({ migrated: 2, written: 2 });

    // revenue: i1 + i2 migrated; i3 rejected → its month differs? all three are in 2026-02 → mismatch is reported
    expect(report.revenueByMonth).toEqual([{ month: "2026-02", legacy: 262606 + 1180 + 500, migrated: 262606 + 1180, match: false }]);
    // stock: rice ledger 100-20=80 vs CurrentStock 8 → mismatch; pen 5 = 5
    expect(report.stockMismatches).toEqual([{ product: "Rice", currentStock: 8, ledgerSum: 80 }]);
    expect(report.taxDifferences).toEqual([]);

    const customers = await connection.collection("customers").find({}).sort({ legacyId: 1 }).toArray();
    expect(customers.map((c) => [c.name, c.isDeleted])).toEqual([["Alpha Co", false], ["Alpha Again", true]]);
    expect(customers[0]!.logo.mime).toBe("image/png");
    const invoices = await connection.collection("invoices").find({}).sort({ invoiceNo: 1 }).toArray();
    expect(invoices.map((i) => i.invoiceNo)).toEqual(["INV-001", "KRG/2025-26/00007"]);
    expect(invoices[0]!.ewayBill.mime).toBe("image/png");
    expect(await connection.collection("invoiceCounters").findOne({ _id: "2025-26" as never })).toMatchObject({ lastNo: 7 });
    expect(await connection.collection("fileAssets").countDocuments({ status: "ATTACHED" })).toBe(2);

    const login = await request(app.getHttpServer()).post("/api/v1/auth/login").send({ username: "Anand", password: "Secret#123" }).expect(200);
    expect(login.body.data.accessToken).toBeTruthy();
  });

  it("a clean export reconciles with ok = true", async () => {
    const d = data();
    d.users.pop();
    d.customers = [d.customers[0]!];
    d.products[0]!.CurrentStock = 80;
    d.invoices = d.invoices.slice(0, 2);
    d.invoiceItems = d.invoiceItems.slice(0, 2);
    d.invoices[0]!.TotalCost = 2626.06;
    const report = await importer.run(d, { dryRun: false });
    expect(report.rejected).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it("refuses to import into a database that already has data", async () => {
    await importer.run({ ...data(), users: [], customers: [data().customers[0]!], invoices: [], invoiceItems: [], products: [], stock: [] }, { dryRun: false });
    await expect(importer.run(data(), { dryRun: false })).rejects.toThrow(ImportRefusedError);
  });

  it("skips a user that already exists in the new system", async () => {
    const d = data();
    d.users[0]!.Username = "admin";
    const report = await importer.run(d, { dryRun: false });
    expect(report.counts.InvUser).toMatchObject({ migrated: 0, written: 0 });
    expect(report.warnings.some((w) => w.message.includes("already exists"))).toBe(true);
  });

  it("reads an export folder (UTF-16 and empty files included)", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "krg-export-"));
    const d = data();
    const files = LEGACY_FILES;
    await writeFile(path.join(dir, files.users), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(JSON.stringify(d.users), "utf16le")]));
    await writeFile(path.join(dir, files.customers), JSON.stringify(d.customers));
    await writeFile(path.join(dir, files.products), JSON.stringify(d.products));
    await writeFile(path.join(dir, files.stock), "");
    await writeFile(path.join(dir, files.invoices), JSON.stringify(d.invoices));
    await writeFile(path.join(dir, files.invoiceItems), JSON.stringify(d.invoiceItems));
    const read = await readExport(dir);
    expect(read.users).toHaveLength(2);
    expect(read.stock).toEqual([]);
    expect(read.invoices).toHaveLength(3);
    await rm(path.join(dir, files.users));
    await expect(readExport(dir)).rejects.toThrow(/Missing InvUser.json/);
    await rm(dir, { recursive: true, force: true });
  });
});
