import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const UPLOAD_DIR = mkdtempSync(path.join(tmpdir(), "krg-inv-"));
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
import { Product } from "../products/product.schema";
import { BusinessProfile } from "../settings/business-profile.schema";
import { Invoice, InvoiceCounter } from "./invoice.schema";
import { financialYearOf, todayIst } from "./fy";

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("png body 1")]);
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

describe("invoices (mock database)", () => {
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
  let same: string;
  let other: string;
  let pen: string; // PIECE, 18%, 1000 paise, 50 in stock
  let box: string; // PACK, 5%, 20000 paise, 100 pieces = 10 packs

  const auth = (r: request.Test) => r.set("Authorization", `Bearer ${token}`);
  const post = (url: string, body: object) => auth(request(app.getHttpServer()).post(`${API}${url}`)).send(body);
  const get = (url: string) => auth(request(app.getHttpServer()).get(`${API}${url}`));
  const qty = async (id: string) => (await products.findById(id).lean())!.stock.qtyOnHand;
  const movements = () => connection.collection("stockMovements").find({}).toArray();
  const invoice = (customerId: string, items: { productId: string; quantity: number }[], extra: object = {}) =>
    post("/invoices", { customerId, items, ...extra });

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
    const res = await request(app.getHttpServer()).post(`${API}/auth/login`).send({ username: "admin", password: "AdminPass#1" }).expect(200);
    token = res.body.data.accessToken;
  }, 300_000);

  afterAll(async () => {
    await app.close();
    await rm(UPLOAD_DIR, { recursive: true, force: true });
  }, 60_000);

  beforeEach(async () => {
    await auth(request(app.getHttpServer()).put(`${API}/settings/business-profile`)).send(PROFILE).expect(200);
    same = (await post("/customers", CUSTOMER_SAME).expect(201)).body.data.id;
    other = (await post("/customers", CUSTOMER_OTHER).expect(201)).body.data.id;
    pen = (await post("/products", { name: "Pen", unit: "PIECE", unitPrice: 1000, hsnCode: "9608", gstRate: 18, openingStock: 50 }).expect(201)).body.data.id;
    box = (await post("/products", { name: "Box", unit: "PACK", unitPrice: 20000, hsnCode: "4819", gstRate: 5, openingStock: 100 }).expect(201)).body.data.id;
  });

  afterEach(async () => {
    await Promise.all([invoices, counters, customers, products, profiles, assets, logs].map((m) => (m as Model<object>).deleteMany({})));
    await connection.collection("stockMovements").deleteMany({});
    await rm(UPLOAD_DIR, { recursive: true, force: true });
  });

  it("the migration created the collections and indexes", async () => {
    const idx = Object.fromEntries((await connection.collection("invoices").indexes()).map((i) => [i.name!, i.key]));
    expect(idx.invoiceNo_unique).toEqual({ invoiceNo: 1 });
    expect(idx.date_id_desc).toEqual({ invoiceDate: -1, _id: -1 });
    expect((await connection.db!.listCollections({ name: "invoiceCounters" }).toArray()).length).toBe(1);
  });

  describe("create", () => {
    it("same state: CGST+SGST, generated number, stock taken in pieces, SALE rows, audit, snapshot", async () => {
      const res = await invoice(same, [{ productId: pen, quantity: 2 }, { productId: box, quantity: 3 }]).expect(201);
      const inv = res.body.data;
      const fy = financialYearOf(todayIst());
      expect(inv.invoiceNo).toBe(`KRG/${fy}/00001`);
      expect(inv.status).toBe("ISSUED");
      expect(inv.supplyType).toBe("INTRA");
      expect(inv.invoiceDate.slice(0, 10)).toBe(todayIst());
      // pen: 2000, 18% -> 180+180; box: 60000, 5% -> 1500+1500; raw 65360 -> 65400
      expect(inv.totals).toEqual({ subtotal: 62000, cgst: 1680, sgst: 1680, igst: 0, roundOff: 40, grandTotal: 65400 });
      expect(inv.items[1]).toMatchObject({ lineNo: 2, name: "Box", unit: "PACK", quantity: 3, stockQuantity: 30, igstAmount: 0 });
      expect(inv.customer).toMatchObject({ name: "Same State Co", stateCode: "29" });

      expect(await qty(pen)).toBe(48);
      expect(await qty(box)).toBe(70);
      const rows = await movements();
      expect(rows.filter((m) => m.type === "SALE").map((m) => [String(m.productId), m.quantity, String(m.invoiceId)]).sort()).toEqual(
        [[pen, -2, inv.id], [box, -30, inv.id]].sort(),
      );
      const audit = await logs.find({ entity: "invoice" }).lean();
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({ action: "CREATE", entityId: inv.id });
    });

    it("other state: IGST only", async () => {
      const inv = (await invoice(other, [{ productId: pen, quantity: 2 }]).expect(201)).body.data;
      expect(inv.supplyType).toBe("INTER");
      expect(inv.totals).toMatchObject({ subtotal: 2000, cgst: 0, sgst: 0, igst: 360, grandTotal: 2400, roundOff: 40 });
    });

    it("numbers are sequential and use the prefix at the time", async () => {
      await invoice(same, [{ productId: pen, quantity: 1 }]).expect(201);
      await auth(request(app.getHttpServer()).put(`${API}/settings/business-profile`)).send({ ...PROFILE, invoicePrefix: "ABC" }).expect(200);
      const second = (await invoice(same, [{ productId: pen, quantity: 1 }]).expect(201)).body.data;
      expect(second.invoiceNo).toBe(`ABC/${financialYearOf(todayIst())}/00002`);
    });

    it("a changed number template applies from the next invoice and the sequence carries on", async () => {
      const before = (await invoice(same, [{ productId: pen, quantity: 1 }]).expect(201)).body.data.invoiceNo as string;
      const seq = Number(before.split("/").pop());
      await auth(request(app.getHttpServer()).put(`${API}/settings/business-profile`)).send({ ...PROFILE, invoiceNumberTemplate: "{prefix}-{FYS}-{SEQ:4}" }).expect(200);
      const next = (await invoice(same, [{ productId: pen, quantity: 1 }]).expect(201)).body.data.invoiceNo as string;
      const fy = financialYearOf(todayIst());
      expect(next).toBe(`KRG-${fy.slice(2, 4)}-${fy.slice(5)}-${String(seq + 1).padStart(4, "0")}`);
      await auth(request(app.getHttpServer()).put(`${API}/settings/business-profile`)).send(PROFILE).expect(200); // back to the default
    });

    it("copies prices: a later product edit does not change an issued invoice", async () => {
      const id = (await invoice(same, [{ productId: pen, quantity: 1 }]).expect(201)).body.data.id;
      await auth(request(app.getHttpServer()).patch(`${API}/products/${pen}`)).send({ unitPrice: 9999 }).expect(200);
      expect((await get(`/invoices/${id}`).expect(200)).body.data.items[0].unitPrice).toBe(1000);
    });

    it("409 INSUFFICIENT_STOCK names the product and saves nothing (no number used, no stock moved)", async () => {
      const res = await invoice(same, [{ productId: pen, quantity: 5 }, { productId: box, quantity: 11 }]).expect(409);
      expect(res.body.code).toBe("INSUFFICIENT_STOCK");
      expect(JSON.stringify(res.body.data)).toContain("Box");
      expect(await invoices.countDocuments()).toBe(0);
      expect(await qty(pen)).toBe(50);
      expect(await counters.countDocuments()).toBe(0);
      expect((await movements()).filter((m) => m.type === "SALE")).toHaveLength(0);
      expect(await logs.countDocuments({ entity: "invoice" })).toBe(0);
      // the number is reused by the next success
      expect((await invoice(same, [{ productId: pen, quantity: 1 }]).expect(201)).body.data.invoiceNo).toMatch(/00001$/);
    });

    it("409 BUSINESS_PROFILE_MISSING without a profile", async () => {
      await profiles.deleteMany({});
      expect((await invoice(same, [{ productId: pen, quantity: 1 }]).expect(409)).body.code).toBe("BUSINESS_PROFILE_MISSING");
    });

    it("400 for unknown customer, inactive or deleted product, duplicate product", async () => {
      const bad = "0123456789abcdef01234567";
      expect(JSON.stringify((await invoice(bad, [{ productId: pen, quantity: 1 }]).expect(400)).body.data)).toContain("customerId");
      await auth(request(app.getHttpServer()).patch(`${API}/products/${pen}`)).send({ isActive: false }).expect(200);
      const r = await invoice(same, [{ productId: box, quantity: 1 }, { productId: pen, quantity: 1 }]).expect(400);
      expect(JSON.stringify(r.body.data)).toContain("items.1.productId");
      const d = await invoice(same, [{ productId: box, quantity: 1 }, { productId: box, quantity: 1 }]).expect(400);
      expect(JSON.stringify(d.body.data)).toContain("items.1.productId");
      await customers.updateOne({ _id: same }, { isDeleted: true });
      await invoice(same, [{ productId: box, quantity: 1 }]).expect(400);
    });

    it.each([
      ["no lines", { items: [] }],
      ["zero quantity", { items: [{ productId: "0123456789abcdef01234567", quantity: 0 }] }],
      ["fractional quantity", { items: [{ productId: "0123456789abcdef01234567", quantity: 1.5 }] }],
      ["unknown field", { total: 5 }],
      ["bad date text", { invoiceDate: "09-11-2026" }],
    ])("400 for %s", async (_n, patch) => {
      await post("/invoices", { customerId: same, items: [{ productId: pen, quantity: 1 }], ...patch }).expect(400);
    });

    it("more than 50 lines is refused", async () => {
      const items = Array.from({ length: 51 }, () => ({ productId: pen, quantity: 1 }));
      await invoice(same, items).expect(400);
    });

    it("invoice date: today default, earlier in the year ok, future / other year refused", async () => {
      const today = todayIst();
      const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
      const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
      const fyStart = `${financialYearOf(today).slice(0, 4)}-04-01`;
      await invoice(same, [{ productId: pen, quantity: 1 }], { invoiceDate: tomorrow }).expect(400);
      await invoice(same, [{ productId: pen, quantity: 1 }], { invoiceDate: "2026-02-30" }).expect(400);
      const before = new Date(Date.parse(`${fyStart}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
      await invoice(same, [{ productId: pen, quantity: 1 }], { invoiceDate: before }).expect(400);
      if (yesterday >= fyStart) {
        const ok = (await invoice(same, [{ productId: pen, quantity: 1 }], { invoiceDate: yesterday }).expect(201)).body.data;
        expect(ok.invoiceDate.slice(0, 10)).toBe(yesterday);
      }
    });

    it("401 when signed out", async () => {
      await request(app.getHttpServer()).post(`${API}/invoices`).send({}).expect(401);
      await request(app.getHttpServer()).get(`${API}/invoices`).expect(401);
    });

    it("parallel invoices for the last units: only as many succeed as stock allows, numbers stay gap-free", async () => {
      await products.updateOne({ _id: pen }, { "stock.qtyOnHand": 3 });
      const results = await Promise.all(Array.from({ length: 6 }, () => invoice(same, [{ productId: pen, quantity: 1 }])));
      const ok = results.filter((r) => r.status === 201);
      expect(ok).toHaveLength(3);
      expect(results.filter((r) => r.status === 409)).toHaveLength(3);
      expect(await qty(pen)).toBe(0);
      const nos = (await invoices.find({}).lean()).map((i) => i.invoiceNo).sort();
      expect(nos.map((n) => Number(n.split("/")[2]))).toEqual([1, 2, 3]);
    }, 60_000);
  });

  describe("edit (notes only)", () => {
    const patch = (id: string, body: object) => auth(request(app.getHttpServer()).patch(`${API}/invoices/${id}`)).send(body);

    it("saves notes, clears them, audits once per real change, and never touches lines or totals", async () => {
      const issued = (await invoice(same, [{ productId: pen, quantity: 2 }]).expect(201)).body.data;
      const res = await patch(issued.id, { notes: "  Deliver to the Mysuru branch  " }).expect(200);
      expect(res.body.data.notes).toBe("Deliver to the Mysuru branch");
      expect(res.body.data.totals).toEqual(issued.totals);
      expect(res.body.data.invoiceNo).toBe(issued.invoiceNo);

      const count = () => logs.countDocuments({ entityId: issued.id, action: "UPDATE" });
      expect(await count()).toBe(1);
      await patch(issued.id, { notes: "Deliver to the Mysuru branch" }).expect(200); // same text: no new row
      expect(await count()).toBe(1);
      expect((await patch(issued.id, { notes: "" }).expect(200)).body.data.notes).toBeUndefined();
      expect(await count()).toBe(2);
    });

    it("refuses fields that are locked, long notes, a cancelled invoice and unknown ids", async () => {
      const issued = (await invoice(same, [{ productId: pen, quantity: 1 }]).expect(201)).body.data;
      for (const body of [{ items: [] }, { totals: { grandTotal: 1 } }, { invoiceNo: "X/1" }, { status: "ISSUED" }]) {
        await patch(issued.id, body).expect(400);
      }
      await patch(issued.id, { notes: "x".repeat(301) }).expect(400);
      await auth(request(app.getHttpServer()).post(`${API}/invoices/${issued.id}/cancel`)).send({ reason: "Test cancel" }).expect(200);
      const res = await patch(issued.id, { notes: "late" }).expect(409);
      expect(res.body.code).toBe("INVOICE_CANCELLED");
      await patch("64b7f0c2a1b2c3d4e5f60718", { notes: "x" }).expect(404);
    });
  });

  describe("cancel", () => {
    it("marks cancelled, returns stock with SALE_CANCEL rows, audits CANCEL, only once", async () => {
      const inv = (await invoice(same, [{ productId: pen, quantity: 2 }, { productId: box, quantity: 3 }]).expect(201)).body.data;
      const res = await post(`/invoices/${inv.id}/cancel`, { reason: "Wrong customer" }).expect(200);
      expect(res.body.data).toMatchObject({ status: "CANCELLED", cancelReason: "Wrong customer", invoiceNo: inv.invoiceNo });
      expect(await qty(pen)).toBe(50);
      expect(await qty(box)).toBe(100);
      const back = (await movements()).filter((m) => m.type === "SALE_CANCEL");
      expect(back.map((m) => m.quantity).sort((a, b) => a - b)).toEqual([2, 30]);
      expect(back.every((m) => String(m.invoiceId) === inv.id)).toBe(true);
      expect(await logs.countDocuments({ action: "CANCEL", entityId: inv.id })).toBe(1);

      const again = await post(`/invoices/${inv.id}/cancel`, { reason: "Again" }).expect(409);
      expect(again.body.code).toBe("INVOICE_ALREADY_CANCELLED");
      expect(await qty(pen)).toBe(50);
    });

    it("works even when the product was deleted after the sale", async () => {
      const inv = (await invoice(same, [{ productId: pen, quantity: 2 }]).expect(201)).body.data;
      await auth(request(app.getHttpServer()).delete(`${API}/products/${pen}`)).expect(204);
      await post(`/invoices/${inv.id}/cancel`, { reason: "Returned" }).expect(200);
      expect((await products.findById(pen).lean())!.stock.qtyOnHand).toBe(50);
    });

    it("parallel cancels return the stock once", async () => {
      const inv = (await invoice(same, [{ productId: pen, quantity: 5 }]).expect(201)).body.data;
      const rs = await Promise.all([1, 2, 3].map(() => post(`/invoices/${inv.id}/cancel`, { reason: "Dup" })));
      expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
      expect(await qty(pen)).toBe(50);
    }, 60_000);

    it("400 without a reason, 404 unknown", async () => {
      const inv = (await invoice(same, [{ productId: pen, quantity: 1 }]).expect(201)).body.data;
      await post(`/invoices/${inv.id}/cancel`, {}).expect(400);
      await post(`/invoices/${inv.id}/cancel`, { reason: "ab" }).expect(400);
      await post(`/invoices/0123456789abcdef01234567/cancel`, { reason: "Nope nope" }).expect(404);
      await post(`/invoices/xyz/cancel`, { reason: "Nope nope" }).expect(404);
    });
  });

  describe("read", () => {
    it("lists with search, status, customer, date filters, sort and paging", async () => {
      const a = (await invoice(same, [{ productId: pen, quantity: 1 }]).expect(201)).body.data;
      const b = (await invoice(other, [{ productId: pen, quantity: 2 }]).expect(201)).body.data;
      await post(`/invoices/${a.id}/cancel`, { reason: "Test cancel" }).expect(200);

      const all = (await get("/invoices").expect(200)).body.data;
      expect(all).toMatchObject({ page: 1, pageSize: 10, total: 2, totalPages: 1 });
      expect(all.items[0]).toMatchObject({ id: b.id, customerName: "Other State Co", itemCount: 1, hasEwayBill: false });
      expect((await get("/invoices?status=CANCELLED").expect(200)).body.data.items.map((i: { id: string }) => i.id)).toEqual([a.id]);
      expect((await get(`/invoices?customerId=${other}`).expect(200)).body.data.total).toBe(1);
      expect((await get("/invoices?q=same%20state").expect(200)).body.data.total).toBe(1);
      expect((await get(`/invoices?q=${encodeURIComponent(b.invoiceNo)}`).expect(200)).body.data.total).toBe(1);
      expect((await get("/invoices?q=.*").expect(200)).body.data.total).toBe(0);
      expect((await get(`/invoices?from=${todayIst()}&to=${todayIst()}`).expect(200)).body.data.total).toBe(2);
      expect((await get("/invoices?from=2000-01-01&to=2000-12-31").expect(200)).body.data.total).toBe(0);
      expect((await get("/invoices?sort=grandTotal").expect(200)).body.data.items[0].id).toBe(a.id);
      expect((await get("/invoices?pageSize=10&page=2").expect(200)).body.data.items).toHaveLength(0);
      await get("/invoices?status=NOPE").expect(400);
      await get("/invoices?from=2026-13-01").expect(400);
      await get("/invoices?from=2026-05-01&to=2026-04-01").expect(400);
      await get("/invoices?pageSize=7").expect(400);
    });

    it("gets one with every line; 404 for unknown or malformed id", async () => {
      const inv = (await invoice(same, [{ productId: pen, quantity: 1 }, { productId: box, quantity: 1 }]).expect(201)).body.data;
      const res = (await get(`/invoices/${inv.id}`).expect(200)).body.data;
      expect(res.items).toHaveLength(2);
      await get("/invoices/0123456789abcdef01234567").expect(404);
      await get("/invoices/nope").expect(404);
    });

    it("stock history links each sale to its invoice", async () => {
      const inv = (await invoice(same, [{ productId: pen, quantity: 1 }]).expect(201)).body.data;
      const res = (await get(`/products/${pen}/stock-movements`).expect(200)).body.data;
      const sale = res.items.find((m: { type: string }) => m.type === "SALE");
      expect(String(sale.invoiceId)).toBe(inv.id);
    });
  });

  describe("pdf", () => {
    const pdfOf = (id: string) =>
      auth(request(app.getHttpServer()).get(`${API}/invoices/${id}/pdf`))
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on("data", (c: Buffer) => chunks.push(c));
          res.on("end", () => cb(null, Buffer.concat(chunks)));
        });

    it("downloads a real PDF named after the invoice number, for issued and cancelled invoices", async () => {
      const inv = (await invoice(same, [{ productId: pen, quantity: 2 }, { productId: box, quantity: 1 }]).expect(201)).body.data;
      const res = await pdfOf(inv.id).expect(200);
      expect(res.headers["content-type"]).toBe("application/pdf");
      expect(res.headers["content-disposition"]).toBe(`attachment; filename="${inv.invoiceNo.replace(/\//g, "-")}.pdf"`);
      const body = res.body as Buffer;
      expect(body.subarray(0, 5).toString()).toBe("%PDF-");
      expect(body.length).toBeGreaterThan(2000);

      await auth(request(app.getHttpServer()).post(`${API}/invoices/${inv.id}/cancel`)).send({ reason: "wrong customer" }).expect(200);
      expect(((await pdfOf(inv.id).expect(200)).body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
    });

    it("404 for an unknown invoice and 401 without a token", async () => {
      await pdfOf("0123456789abcdef01234567").expect(404);
      await request(app.getHttpServer()).get(`${API}/invoices/0123456789abcdef01234567/pdf`).expect(401);
    });
  });

  describe("e-way bill", () => {
    it("attach, download, replace, remove; not for a cancelled invoice", async () => {
      const inv = (await invoice(same, [{ productId: pen, quantity: 1 }]).expect(201)).body.data;
      const url = `${API}/invoices/${inv.id}/eway-bill`;
      await auth(request(app.getHttpServer()).get(url)).expect(404);
      const up = await auth(request(app.getHttpServer()).put(url)).attach("file", png, { filename: "e.png", contentType: "image/png" }).expect(200);
      expect(up.body.data.ewayBill).toMatchObject({ mime: "image/png", size: png.length });
      expect((await get("/invoices").expect(200)).body.data.items[0].hasEwayBill).toBe(true);
      const dl = await auth(request(app.getHttpServer()).get(url)).expect(200);
      expect(dl.headers["content-type"]).toContain("image/png");
      await auth(request(app.getHttpServer()).put(url)).attach("file", Buffer.from("not an image"), { filename: "e.txt", contentType: "text/plain" }).expect(415);
      await auth(request(app.getHttpServer()).delete(url)).expect(204);
      await auth(request(app.getHttpServer()).delete(url)).expect(404);
      await post(`/invoices/${inv.id}/cancel`, { reason: "Cancel it" }).expect(200);
      await auth(request(app.getHttpServer()).put(url)).attach("file", png, { filename: "e.png", contentType: "image/png" }).expect(409);
    });
  });
});
