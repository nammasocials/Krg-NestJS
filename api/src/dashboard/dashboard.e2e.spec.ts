import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const UPLOAD_DIR = mkdtempSync(path.join(tmpdir(), "krg-dash-"));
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
import { getConnectionToken } from "@nestjs/mongoose";
import { Test } from "@nestjs/testing";
import { rm } from "node:fs/promises";
import type { Connection } from "mongoose";
import request from "supertest";
import { AppModule } from "../app.module";
import { configureApp } from "../app.setup";
import { financialYearOf, todayIst } from "../invoices/fy";

const API = "/api/v1";
const customer = (name: string, gstin: string) => ({
  name,
  email: "a@example.com",
  phone: "9876543210",
  address: { line: "1 Road", city: "Mysuru", pincode: "570001" },
  gstin,
});

describe("dashboard (mock database)", () => {
  let app: INestApplication;
  let connection: Connection;
  let token: string;

  const auth = (r: request.Test) => r.set("Authorization", `Bearer ${token}`);
  const post = (url: string, body: object) => auth(request(app.getHttpServer()).post(`${API}${url}`)).send(body);
  const get = (url: string) => auth(request(app.getHttpServer()).get(`${API}${url}`));

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    connection = app.get<Connection>(getConnectionToken());
    const res = await request(app.getHttpServer()).post(`${API}/auth/login`).send({ username: "admin", password: "AdminPass#1" }).expect(200);
    token = res.body.data.accessToken;
  }, 300_000);

  afterAll(async () => {
    await app.close();
    await rm(UPLOAD_DIR, { recursive: true, force: true });
  }, 60_000);

  afterEach(async () => {
    for (const name of ["customers", "products", "invoices", "invoiceCounters", "auditLogs", "stockMovements", "settings"]) {
      await connection.collection(name).deleteMany({});
    }
  });

  it("401 when signed out", async () => {
    for (const p of ["summary", "top-customers", "activity"]) await request(app.getHttpServer()).get(`${API}/dashboard/${p}`).expect(401);
  });

  it("an empty system gives zeros and empty lists", async () => {
    const s = (await get("/dashboard/summary").expect(200)).body.data;
    expect(s).toEqual({
      financialYear: financialYearOf(todayIst()),
      customers: 0,
      products: { total: 0, active: 0, lowStock: 0, outOfStock: 0 },
      invoices: { issued: 0, cancelled: 0, issuedToday: 0, revenue: 0 },
    });
    expect((await get("/dashboard/top-customers").expect(200)).body.data).toEqual([]);
    expect((await get("/dashboard/activity").expect(200)).body.data).toEqual([]);
  });

  it("counts, revenue, top customers and the activity feed follow the data", async () => {
    await auth(request(app.getHttpServer()).put(`${API}/settings/business-profile`))
      .send({ name: "Krg Traders", gstin: "29AAPFU0939F1ZR", address: "12 Market Road", invoicePrefix: "KRG" })
      .expect(200);
    const a = (await post("/customers", customer("Alpha Co", "29AAPFU0939F1ZR")).expect(201)).body.data.id;
    const b = (await post("/customers", customer("Beta Co", "27AAPFU0939F1ZV")).expect(201)).body.data.id;
    const pen = (await post("/products", { name: "Pen", unit: "PIECE", unitPrice: 10000, hsnCode: "9608", gstRate: 0, openingStock: 12 }).expect(201)).body.data.id;
    await post("/products", { name: "Low", unit: "PIECE", unitPrice: 100, hsnCode: "9608", gstRate: 0, openingStock: 4 }).expect(201);
    await post("/products", { name: "Empty", unit: "PIECE", unitPrice: 100, hsnCode: "9608", gstRate: 0 }).expect(201);

    await post("/invoices", { customerId: a, items: [{ productId: pen, quantity: 1 }] }).expect(201); // 100.00
    await post("/invoices", { customerId: b, items: [{ productId: pen, quantity: 3 }] }).expect(201); // 300.00
    const c = (await post("/invoices", { customerId: b, items: [{ productId: pen, quantity: 2 }] }).expect(201)).body.data;
    await post(`/invoices/${c.id}/cancel`, { reason: "Test cancel" }).expect(200);
    await post(`/products/${pen}/stock-in`, { quantity: 5 }).expect(201);

    const s = (await get("/dashboard/summary").expect(200)).body.data;
    expect(s.customers).toBe(2);
    expect(s.products).toEqual({ total: 3, active: 3, lowStock: 1, outOfStock: 1 }); // pen ends at 12-1-3-2+2+5=13, so only "Low" is low
    expect(s.invoices).toEqual({ issued: 2, cancelled: 1, issuedToday: 2, revenue: 40000 });

    const top = (await get("/dashboard/top-customers").expect(200)).body.data;
    expect(top).toEqual([
      { customerId: b, name: "Beta Co", invoices: 1, total: 30000 },
      { customerId: a, name: "Alpha Co", invoices: 1, total: 10000 },
    ]);
    expect((await get("/dashboard/top-customers?limit=1").expect(200)).body.data).toHaveLength(1);

    const feed = (await get("/dashboard/activity?limit=50").expect(200)).body.data;
    expect(feed[0]).toMatchObject({ description: "Changed stock of product Pen", redirectUrl: `/product/${pen}`, actor: "Administrator" });
    const text = feed.map((f: { description: string }) => f.description);
    expect(text).toEqual(expect.arrayContaining(["Added customer Alpha Co", "Added product Pen", "Updated business details"]));
    expect(text.filter((t: string) => t.startsWith("Issued invoice KRG/"))).toHaveLength(3);
    expect(text.filter((t: string) => t.startsWith("Cancelled invoice KRG/"))).toHaveLength(1);
    expect((await get("/dashboard/activity?limit=2").expect(200)).body.data).toHaveLength(2);
    // newest first
    const times = feed.map((f: { at: string }) => Date.parse(f.at));
    expect([...times].sort((x, y) => y - x)).toEqual(times);
  });

  it.each(["limit=0", "limit=51", "limit=x", "limit=1.5"])("400 for %s", async (q) => {
    await get(`/dashboard/activity?${q}`).expect(400);
    await get(`/dashboard/top-customers?${q}`).expect(400);
  });

  describe("module overviews", () => {
    it("agree with the dashboard summary and carry the newest rows", async () => {
      const sum = (await get("/dashboard/summary").expect(200)).body.data;
      const c = (await get("/dashboard/overview/customers").expect(200)).body.data;
      const p = (await get("/dashboard/overview/products").expect(200)).body.data;
      const inv = (await get("/dashboard/overview/invoices").expect(200)).body.data;

      expect(c.total).toBe(sum.customers);
      expect(c.addedThisMonth).toBeLessThanOrEqual(c.total);
      expect(c.topStates.reduce((n: number, s: { count: number }) => n + s.count, 0)).toBeLessThanOrEqual(c.total);
      expect(c.recent.length).toBeLessThanOrEqual(5);

      expect(p).toMatchObject({ total: sum.products.total, active: sum.products.active, lowStock: sum.products.lowStock, outOfStock: sum.products.outOfStock, lowStockThreshold: 10 });
      expect(p.inactive).toBe(p.total - p.active);
      expect(p.byUnit.reduce((n: number, u: { count: number }) => n + u.count, 0)).toBe(p.total);

      expect(inv).toMatchObject({ financialYear: sum.financialYear, issued: sum.invoices.issued, cancelled: sum.invoices.cancelled, revenue: sum.invoices.revenue });
      expect(inv.supply.intra + inv.supply.inter).toBe(inv.issued);
      expect(inv.average).toBe(inv.issued ? Math.round(inv.revenue / inv.issued) : 0);
      expect(inv.recent.length).toBeLessThanOrEqual(5);
      if (inv.recent.length) expect(inv.recent[0]).toMatchObject({ invoiceNo: expect.any(String), customerName: expect.any(String), grandTotal: expect.any(Number) });
    });

    it("needs a signed-in user", async () => {
      for (const m of ["customers", "products", "invoices"]) {
        await request(app.getHttpServer()).get(`${API}/dashboard/overview/${m}`).expect(401);
      }
    });
  });
});
