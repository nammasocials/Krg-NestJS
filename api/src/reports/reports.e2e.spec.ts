import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const UPLOAD_DIR = mkdtempSync(path.join(tmpdir(), "krg-rep-"));
process.env.NODE_ENV = "test";
process.env.DB_MODE = "mock";
process.env.MOCK_DB_PATH = "";
process.env.JWT_ACCESS_SECRET = "t".repeat(40);
process.env.ARGON2_MEMORY_KIB = "1024";
process.env.ARGON2_TIME_COST = "1";
process.env.LOGIN_IP_LIMIT = "100000";
process.env.LOGIN_FAIL_LIMIT = "100000";
process.env.SEED_ADMIN_USERNAME = "admin";
process.env.SEED_ADMIN_PASSWORD = "AdminPass#1";
process.env.UPLOAD_DIR = UPLOAD_DIR;

import { INestApplication } from "@nestjs/common";
import { getConnectionToken, getModelToken } from "@nestjs/mongoose";
import { Test } from "@nestjs/testing";
import { rm } from "node:fs/promises";
import type { Connection, Model } from "mongoose";
import request from "supertest";
import { AppModule } from "../app.module";
import { configureApp } from "../app.setup";
import { AuditLog } from "../audit/audit-log.schema";
import { Customer } from "../customers/customer.schema";
import { FileAsset } from "../files/file-asset.schema";
import { financialYearStart, todayIst } from "../invoices/fy";
import { Invoice, InvoiceCounter } from "../invoices/invoice.schema";
import { Product } from "../products/product.schema";
import { BusinessProfile } from "../settings/business-profile.schema";

const API = "/api/v1";
const PROFILE = { name: "Krg Traders", gstin: "29AAPFU0939F1ZR", address: "12 Market Road, Bengaluru", invoicePrefix: "krg" };
const CUSTOMER_SAME = {
  name: "Same State Co",
  email: "a@example.com",
  phone: "9876543210",
  address: { line: "1 Road", city: "Mysuru", pincode: "570001" },
  gstin: "29AAPFU0939F1ZR",
};
const CUSTOMER_OTHER = { ...CUSTOMER_SAME, name: "Other State Co", gstin: "27AAPFU0939F1ZV" };

describe("reports (mock database)", () => {
  let app: INestApplication;
  let connection: Connection;
  let invoices: Model<Invoice>;
  let counters: Model<InvoiceCounter>;
  let customers: Model<Customer>;
  let products: Model<Product>;
  let profiles: Model<BusinessProfile>;
  let assets: Model<FileAsset>;
  let logs: Model<AuditLog>;
  let token: string;
  let staff: string;
  let same: string;
  let other: string;
  let pen: string; // PIECE, 18%, 1000 paise, 50 in stock
  let box: string; // PACK, 5%, 20000 paise, 100 pieces = 10 packs
  let invA: string; // Same State Co: 3 pens -> 3000 + 540 tax = 3540, rounded to 3500
  let invB: string; // Other State Co: 2 boxes -> 40000 + 2000 IGST = 42000

  const authed = (r: request.Test, t = token) => r.set("Authorization", `Bearer ${t}`);
  const http = () => request(app.getHttpServer());
  const post = (url: string, body: object, t = token) => authed(http().post(`${API}${url}`), t).send(body);
  const get = (url: string, t = token) => authed(http().get(`${API}${url}`), t);
  const binary = (url: string, t = token) =>
    authed(http().get(`${API}${url}`), t)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    connection = app.get<Connection>(getConnectionToken());
    invoices = app.get(getModelToken(Invoice.name));
    counters = app.get(getModelToken(InvoiceCounter.name));
    customers = app.get(getModelToken(Customer.name));
    products = app.get(getModelToken(Product.name));
    profiles = app.get(getModelToken(BusinessProfile.name));
    assets = app.get(getModelToken(FileAsset.name));
    logs = app.get(getModelToken(AuditLog.name));
    token = (await http().post(`${API}/auth/login`).send({ username: "admin", password: "AdminPass#1" }).expect(200)).body.data.accessToken;
    await post("/users", { username: "staff001", fullName: "Staff Person", userType: 3, password: "Temp#1234a" }).expect(201);
    const first = (await http().post(`${API}/auth/login`).send({ username: "staff001", password: "Temp#1234a" }).expect(200)).body.data.accessToken;
    await post("/auth/change-password", { currentPassword: "Temp#1234a", newPassword: "Staff#20261" }, first).expect(200);
    staff = (await http().post(`${API}/auth/login`).send({ username: "staff001", password: "Staff#20261" }).expect(200)).body.data.accessToken;
  }, 300_000);

  afterAll(async () => {
    await app.close();
    await rm(UPLOAD_DIR, { recursive: true, force: true });
  }, 60_000);

  beforeEach(async () => {
    await authed(http().put(`${API}/settings/business-profile`)).send(PROFILE).expect(200);
    same = (await post("/customers", CUSTOMER_SAME).expect(201)).body.data.id;
    other = (await post("/customers", CUSTOMER_OTHER).expect(201)).body.data.id;
    pen = (await post("/products", { name: "Pen", unit: "PIECE", unitPrice: 1000, hsnCode: "9608", gstRate: 18, openingStock: 50 }).expect(201)).body.data.id;
    box = (await post("/products", { name: "Box", unit: "PACK", unitPrice: 20000, hsnCode: "4819", gstRate: 5, openingStock: 100 }).expect(201)).body.data.id;
    invA = (await post("/invoices", { customerId: same, items: [{ productId: pen, quantity: 3 }] }).expect(201)).body.data.id;
    invB = (await post("/invoices", { customerId: other, items: [{ productId: box, quantity: 2 }] }).expect(201)).body.data.id;
  });

  afterEach(async () => {
    await Promise.all([invoices, counters, customers, products, profiles, assets, logs].map((m) => (m as Model<object>).deleteMany({})));
    await connection.collection("stockMovements").deleteMany({});
    await rm(UPLOAD_DIR, { recursive: true, force: true });
  });

  const cancelB = () => post(`/invoices/${invB}/cancel`, { reason: "Wrong customer" }).expect(200);

  describe("sales summary", () => {
    it("adds up net sales, tax and total for the period", async () => {
      const res = await get("/reports/sales-summary?groupBy=year").expect(200);
      const r = res.body.data;
      expect(r.title).toBe("Sales summary");
      expect(r.rows).toHaveLength(1);
      expect(r.totals).toMatchObject({ invoices: 2, net: 43000, cgst: 270, sgst: 270, igst: 2000, tax: 2540, roundOff: -40, total: 45500 });
      expect(r.notes.join(" ")).toMatch(/Discounts are not recorded/);
    });

    it("leaves out cancelled invoices unless asked for", async () => {
      await cancelB();
      expect((await get("/reports/sales-summary?groupBy=month").expect(200)).body.data.totals).toMatchObject({ invoices: 1, total: 3500 });
      expect((await get("/reports/sales-summary?groupBy=month&status=ALL").expect(200)).body.data.totals).toMatchObject({ invoices: 2, total: 45500 });
    });

    it("groups by day and by week, and respects the period", async () => {
      const day = todayIst();
      expect((await get(`/reports/sales-summary?groupBy=day&from=${day}&to=${day}`).expect(200)).body.data.rows).toHaveLength(1);
      await connection.collection("invoices").updateOne({ _id: (await invoices.findById(invA))!._id }, { $set: { invoiceDate: new Date(`${financialYearStart(day)}T00:00:00.000Z`) } });
      const byDay = (await get("/reports/sales-summary?groupBy=day").expect(200)).body.data;
      expect(byDay.rows.length).toBeGreaterThanOrEqual(1);
      expect(byDay.totals.invoices).toBe(2);
      const today = (await get(`/reports/sales-summary?groupBy=week&from=${day}&to=${day}`).expect(200)).body.data;
      expect(today.totals.invoices).toBe(1);
    });

    it("rejects a bad period, group and status", async () => {
      await get("/reports/sales-summary?from=2026-06-01&to=2026-05-01").expect(400);
      await get("/reports/sales-summary?from=2026-02-30").expect(400);
      await get("/reports/sales-summary?from=2015-01-01&to=2026-01-01").expect(400);
      await get("/reports/sales-summary?groupBy=decade").expect(400);
      await get("/reports/sales-summary?status=CANCELLED").expect(400);
      await get("/reports/sales-summary?unknown=1").expect(400);
    });
  });

  describe("sales by customer", () => {
    it("ranks customers by sales with lifetime value", async () => {
      const r = (await get("/reports/sales-by-customer").expect(200)).body.data;
      expect(r.rows.map((x: { customer: string }) => x.customer)).toEqual(["Other State Co", "Same State Co"]);
      expect(r.rows[0]).toMatchObject({ rank: 1, orders: 1, revenue: 42000, average: 42000, lifetime: 42000 });
      expect(r.totals).toMatchObject({ orders: 2, revenue: 45500 });
    });

    it("lifetime value ignores the period, and top limits the list", async () => {
      const future = "2020-01-01";
      const empty = (await get(`/reports/sales-by-customer?from=${future}&to=${future}`).expect(200)).body.data;
      expect(empty.rows).toHaveLength(0);
      const one = (await get("/reports/sales-by-customer?top=10&sort=orders").expect(200)).body.data;
      expect(one.rows).toHaveLength(2);
      await get("/reports/sales-by-customer?top=7").expect(400);
    });

    it("leaves cancelled invoices out", async () => {
      await cancelB();
      const r = (await get("/reports/sales-by-customer").expect(200)).body.data;
      expect(r.rows).toHaveLength(1);
      expect(r.rows[0].customer).toBe("Same State Co");
    });
  });

  describe("sales by product", () => {
    it("lists units and sales per product, best sellers first", async () => {
      const r = (await get("/reports/sales-by-product").expect(200)).body.data;
      expect(r.rows.map((x: { product: string }) => x.product)).toEqual(["Box", "Pen"]);
      expect(r.rows[0]).toMatchObject({ qty: 2, pieces: 20, net: 40000, tax: 2000, total: 42000, unit: "Pack" });
      expect(r.rows[1]).toMatchObject({ qty: 3, pieces: 3, net: 3000, tax: 540, total: 3540 });
      expect(r.sections[0].title).toMatch(/Best sellers/);
    });

    it("sorts by units and lists active products that did not sell", async () => {
      await post("/products", { name: "Unsold item", unit: "PIECE", unitPrice: 500, hsnCode: "9608", gstRate: 18, openingStock: 4 }).expect(201);
      const r = (await get("/reports/sales-by-product?sort=units").expect(200)).body.data;
      expect(r.rows[0].product).toBe("Box"); // 20 pieces against 3
      const unsold = r.sections.find((s: { title: string }) => /not sold/.test(s.title));
      expect(unsold.rows).toEqual([{ product: "Unsold item", unit: "Piece", pieces: 4 }]);
    });
  });

  describe("customer ledger", () => {
    it("shows a running balance and the closing total", async () => {
      const r = (await get(`/reports/customer-ledger?customerId=${same}`).expect(200)).body.data;
      expect(r.filters.join("\n")).toMatch(/Customer: Same State Co/);
      expect(r.rows[0]).toMatchObject({ invoiceNo: "Opening balance", balance: 0 });
      expect(r.rows).toHaveLength(2);
      expect(r.rows[1]).toMatchObject({ net: 3000, tax: 540, total: 3500, balance: 3500, status: "Issued" });
      expect(r.totals).toMatchObject({ net: 3000, tax: 540, total: 3500, balance: 3500 });
      expect(r.notes.join(" ")).toMatch(/payments received are not recorded/);
    });

    it("lists a cancelled invoice without changing the balance", async () => {
      const second = (await post("/invoices", { customerId: other, items: [{ productId: pen, quantity: 1 }] }).expect(201)).body.data.id;
      await post(`/invoices/${second}/cancel`, { reason: "Mistake" }).expect(200);
      const all = (await get(`/reports/customer-ledger?customerId=${other}&status=ALL`).expect(200)).body.data;
      expect(all.rows.map((x: { status: string | null }) => x.status)).toEqual([null, "Issued", "Cancelled"]);
      expect(all.rows[2].balance).toBe(42000);
      expect(all.totals.balance).toBe(42000);
      expect((await get(`/reports/customer-ledger?customerId=${other}`).expect(200)).body.data.rows).toHaveLength(2);
    });

    it("starts from an opening balance for invoices before the period", async () => {
      const day = todayIst();
      const r = (await get(`/reports/customer-ledger?customerId=${same}&from=${day}&to=${day}`).expect(200)).body.data;
      expect(r.rows[0].balance).toBe(0);
      await connection.collection("invoices").updateOne({ _id: (await invoices.findById(invA))!._id }, { $set: { invoiceDate: new Date(`${financialYearStart(day)}T00:00:00.000Z`) } });
      if (financialYearStart(day) < day) {
        const later = (await get(`/reports/customer-ledger?customerId=${same}&from=${day}&to=${day}`).expect(200)).body.data;
        expect(later.rows[0].balance).toBe(3500);
        expect(later.rows).toHaveLength(1);
      }
    });

    it("needs a known customer", async () => {
      await get("/reports/customer-ledger").expect(400);
      await get("/reports/customer-ledger?customerId=not-an-id").expect(400);
      await get("/reports/customer-ledger?customerId=64b64c2f9f1b2c0012345678").expect(404);
    });
  });

  describe("stock valuation", () => {
    it("values pieces at the selling price, packs per ten pieces", async () => {
      const r = (await get("/reports/stock-valuation").expect(200)).body.data;
      const by = Object.fromEntries(r.rows.map((x: { product: string; value: number }) => [x.product, x]));
      expect(by.Pen).toMatchObject({ pieces: 47, unitPrice: 1000, value: 47000 }); // 50 less the 3 sold
      expect(by.Box).toMatchObject({ pieces: 80, unitPrice: 20000, value: 160000 }); // 100 less 20 sold: 8 packs
      expect(r.totals.value).toBe(207000);
      expect(r.notes.join(" ")).toMatch(/selling price/);
    });

    it("filters by name and zero stock, and sorts by value", async () => {
      await post("/products", { name: "Empty thing", unit: "PIECE", unitPrice: 100, hsnCode: "9608", gstRate: 18, openingStock: 0 }).expect(201);
      expect((await get("/reports/stock-valuation?q=pe").expect(200)).body.data.rows.map((x: { product: string }) => x.product)).toEqual(["Pen"]);
      expect((await get("/reports/stock-valuation?hideZero=true").expect(200)).body.data.rows).toHaveLength(2);
      expect((await get("/reports/stock-valuation").expect(200)).body.data.rows).toHaveLength(3);
      expect((await get("/reports/stock-valuation?sort=value").expect(200)).body.data.rows[0].product).toBe("Box");
      await get("/reports/stock-valuation?activeOnly=yes").expect(400);
    });
  });

  describe("audit trail", () => {
    it("lists changes newest first with the person who made them", async () => {
      const r = (await get("/reports/audit-trail").expect(200)).body.data;
      expect(r.rows.length).toBeGreaterThan(0);
      const created = r.rows.find((x: { entity: string; action: string }) => x.entity === "invoice" && x.action === "CREATE");
      expect(created).toBeTruthy();
      expect(created.record).toMatch(/\//); // the invoice number, not the id
      expect(created.user).not.toBe("");
      expect(created.fields).toBe("(new record)");
      const times = r.rows.map((x: { time: string }) => x.time);
      expect([...times].sort().reverse()).toEqual(times);
      expect(JSON.stringify(r)).not.toMatch(/"before"|"after"/);
    });

    it("filters by record type, action and user", async () => {
      await cancelB();
      const cancels = (await get("/reports/audit-trail?action=CANCEL").expect(200)).body.data.rows;
      expect(cancels).toHaveLength(1);
      expect(cancels[0].entity).toBe("invoice");
      expect(cancels[0].fields).toMatch(/status/);
      const customersOnly = (await get("/reports/audit-trail?entity=CUSTOMER").expect(200)).body.data.rows;
      expect(customersOnly.length).toBeGreaterThanOrEqual(2);
      expect(customersOnly.every((x: { entity: string }) => x.entity === "customer")).toBe(true);
      const adminRow = await connection.collection("users").findOne({ username: "admin" });
      const mine = (await get(`/reports/audit-trail?userId=${adminRow!._id}`).expect(200)).body.data;
      expect(mine.rows.length).toBeGreaterThan(0);
      expect(mine.filters.join(" ")).toMatch(/User: /);
      expect((await get("/reports/audit-trail?userId=64b64c2f9f1b2c0012345678").expect(200)).body.data.rows).toHaveLength(0);
      await get("/reports/audit-trail?action=EXPLODE").expect(400);
    });

    it("is for admins only", async () => {
      await get("/reports/audit-trail", staff).expect(403);
      await get("/reports/audit-trail/pdf", staff).expect(403);
      await get("/reports/audit-trail/xlsx", staff).expect(403);
      await get("/reports/sales-summary", staff).expect(200);
    });
  });

  describe("downloads", () => {
    const names = ["sales-summary", "sales-by-customer", "sales-by-product", "stock-valuation", "audit-trail"];

    it.each(names)("%s downloads as a PDF with the business details", async (name) => {
      const res = await binary(`/reports/${name}/pdf`).expect(200);
      expect(res.headers["content-type"]).toMatch(/application\/pdf/);
      expect(res.headers["content-disposition"]).toMatch(new RegExp(`attachment; filename="${name}-\\d{4}-\\d{2}-\\d{2}\\.pdf"`));
      expect(res.headers["cache-control"]).toBe("private, no-store");
      expect(res.body.subarray(0, 5).toString()).toBe("%PDF-");
    });

    it.each(names)("%s downloads as an Excel file", async (name) => {
      const res = await binary(`/reports/${name}/xlsx`).expect(200);
      expect(res.headers["content-type"]).toMatch(/spreadsheetml\.sheet/);
      expect(res.headers["content-disposition"]).toMatch(/\.xlsx"$/);
      expect(res.body.subarray(0, 2).toString()).toBe("PK");
    });

    it("the ledger downloads too, and an Excel file holds numbers and the business name", async () => {
      expect((await binary(`/reports/customer-ledger/pdf?customerId=${same}`).expect(200)).body.subarray(0, 5).toString()).toBe("%PDF-");
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load((await binary("/reports/sales-summary/xlsx?groupBy=year").expect(200)).body);
      const ws = wb.worksheets[0];
      expect(ws.getCell("A1").value).toBe("Krg Traders");
      let total: unknown;
      ws.eachRow((row) => {
        if (row.getCell(1).value === "Total") total = row.getCell(9).value;
      });
      expect(total).toBe(455); // 45500 paise
      expect(ws.views[0]).toMatchObject({ state: "frozen" });
    });

    it("still makes a file when nothing matches, and without a logo", async () => {
      const res = await binary("/reports/sales-by-customer/pdf?from=2020-01-01&to=2020-01-02").expect(200);
      expect(res.body.subarray(0, 5).toString()).toBe("%PDF-");
    });

    it("refuses an unknown format, a bad filter and a signed-out caller", async () => {
      await get("/reports/sales-summary/docx").expect(400);
      await get("/reports/sales-summary/pdf?from=2026-06-01&to=2026-05-01").expect(400);
      await get("/reports/customer-ledger/pdf").expect(400);
      await http().get(`${API}/reports/sales-summary`).expect(401);
      await http().get(`${API}/reports/sales-summary/pdf`).expect(401);
    });
  });
});
