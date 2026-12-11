import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const UPLOAD_DIR = mkdtempSync(path.join(tmpdir(), "krg-biz-"));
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
import { BusinessProfile } from "./business-profile.schema";

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("png body 1")]);
const URL = "/api/v1/settings/business-profile";
const valid = {
  name: "Krg Traders",
  gstin: "29AAPFU0939F1ZR",
  address: "12 Market Road, Bengaluru 560001",
  invoicePrefix: "krg",
};

describe("business profile (mock database)", () => {
  let app: INestApplication;
  let connection: Connection;
  let profiles: Model<BusinessProfile>;
  let logs: Model<AuditLog>;
  let token: string;

  const auth = (r: request.Test, t: string | null = token) => (t ? r.set("Authorization", `Bearer ${t}`) : r);
  const put = (body: object, t: string | null = token) => auth(request(app.getHttpServer()).put(URL), t).send(body);
  const get = (t: string | null = token) => auth(request(app.getHttpServer()).get(URL), t);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    connection = app.get<Connection>(getConnectionToken());
    profiles = app.get<Model<BusinessProfile>>(getModelToken(BusinessProfile.name));
    logs = app.get<Model<AuditLog>>(getModelToken(AuditLog.name));
    const res = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ username: "admin", password: "AdminPass#1" })
      .expect(200);
    token = res.body.data.accessToken;
  }, 300_000);

  afterAll(async () => {
    await app.close();
    await rm(UPLOAD_DIR, { recursive: true, force: true });
  }, 60_000);

  afterEach(async () => {
    await profiles.deleteMany({});
    await logs.deleteMany({});
  });

  it("the migration created the settings collection", async () => {
    const names = (await connection.db!.listCollections({ name: "settings" }).toArray()).map((c) => c.name);
    expect(names).toEqual(["settings"]);
  });

  it("404 BUSINESS_PROFILE_MISSING before the first save", async () => {
    const res = await get().expect(404);
    expect(res.body.code).toBe("BUSINESS_PROFILE_MISSING");
  });

  it("401 when signed out", async () => {
    await get(null).expect(401);
    await put(valid, null).expect(401);
  });

  it("creates, derives the state code, upper-cases the prefix and audits CREATE", async () => {
    const res = await put(valid).expect(200);
    expect(res.body.data).toMatchObject({ name: "Krg Traders", gstin: "29AAPFU0939F1ZR", stateCode: "29", invoicePrefix: "KRG" });
    expect((await get().expect(200)).body.data.stateCode).toBe("29");
    const rows = await logs.find({}).lean();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ entity: "Setting", entityId: "businessProfile", action: "CREATE" });
  });

  it("replaces, audits UPDATE with changed fields; prefix change allowed", async () => {
    await put(valid).expect(200);
    await put({ ...valid, invoicePrefix: "ABC", invoiceFooter: "Thanks" }).expect(200);
    const rows = await logs.find({ action: "UPDATE" }).lean();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.changedFields).toEqual(expect.arrayContaining(["invoicePrefix", "invoiceFooter"]));
  });

  it("keeps the default invoice number template, normalises a custom one and refuses bad ones", async () => {
    expect((await put(valid).expect(200)).body.data.invoiceNumberTemplate).toBe("{PREFIX}/{FY}/{SEQ:5}");
    expect((await put({ ...valid, invoiceNumberTemplate: "{prefix}-{fys}-{seq:4}" }).expect(200)).body.data.invoiceNumberTemplate).toBe("{PREFIX}-{FYS}-{SEQ:4}");
    expect((await put(valid).expect(200)).body.data.invoiceNumberTemplate).toBe("{PREFIX}-{FYS}-{SEQ:4}"); // left out = unchanged
    for (const bad of ["{PREFIX}/{FY}", "{PREFIX}/{SEQ:5}", "{NOPE}/{FY}/{SEQ}", "A B/{FY}/{SEQ}"]) {
      const res = await put({ ...valid, invoiceNumberTemplate: bad }).expect(400);
      expect(res.body.data.errors[0]).toMatch(/^invoiceNumberTemplate /);
    }
  });

  it("saving the same values writes no audit row", async () => {
    await put(valid).expect(200);
    await put(valid).expect(200);
    expect(await logs.countDocuments()).toBe(1);
  });

  it.each([
    ["short name", { name: "K" }, "name"],
    ["bad gstin", { gstin: "29AAPFU0939F1ZX" }, "gstin"],
    ["short address", { address: "abc" }, "address"],
    ["prefix too short", { invoicePrefix: "K" }, "invoicePrefix"],
    ["prefix symbols", { invoicePrefix: "KR-G" }, "invoicePrefix"],
    ["footer too long", { invoiceFooter: "x".repeat(301) }, "invoiceFooter"],
    ["unknown field", { stateCode: "29" }, "stateCode"],
  ])("400 for %s", async (_n, patch, field) => {
    const res = await put({ ...valid, ...patch }).expect(400);
    expect(JSON.stringify(res.body.data.errors)).toContain(field);
    expect(await profiles.countDocuments()).toBe(0);
  });

  it("logo: 404 without profile, upload, download, remove", async () => {
    const up = () => auth(request(app.getHttpServer()).put(`${URL}/logo`)).attach("file", png, { filename: "l.png", contentType: "image/png" });
    await up().expect(404);
    await put(valid).expect(200);
    await auth(request(app.getHttpServer()).get(`${URL}/logo`)).expect(404);
    const res = await up().expect(200);
    expect(res.body.data.logo).toMatchObject({ mime: "image/png", size: png.length });
    const dl = await auth(request(app.getHttpServer()).get(`${URL}/logo`)).expect(200);
    expect(dl.headers["content-type"]).toContain("image/png");
    await auth(request(app.getHttpServer()).delete(`${URL}/logo`)).expect(204);
    await auth(request(app.getHttpServer()).get(`${URL}/logo`)).expect(404);
    await auth(request(app.getHttpServer()).delete(`${URL}/logo`)).expect(404);
    expect(await logs.countDocuments({ action: "UPDATE" })).toBe(2);
  });

  it("branding is public: tenant name and logo are readable without signing in", async () => {
    const branding = () => request(app.getHttpServer()).get("/api/v1/branding");
    expect((await branding().expect(200)).body.data).toEqual({ tenantName: null, hasLogo: false, logoVersion: null });
    await request(app.getHttpServer()).get("/api/v1/branding/logo").expect(404);

    await put(valid).expect(200);
    await auth(request(app.getHttpServer()).put(`${URL}/logo`)).attach("file", png, { filename: "l.png", contentType: "image/png" }).expect(200);
    const data = (await branding().expect(200)).body.data;
    expect(data).toMatchObject({ tenantName: "Krg Traders", hasLogo: true });
    expect(typeof data.logoVersion).toBe("string");
    const img = await request(app.getHttpServer()).get("/api/v1/branding/logo").expect(200);
    expect(img.headers["content-type"]).toContain("image/png");
    await request(app.getHttpServer()).get("/api/v1/branding/logo").set("If-None-Match", img.headers.etag as string).expect(304);
    // nothing but these three fields is public
    expect(Object.keys(data).sort()).toEqual(["hasLogo", "logoVersion", "tenantName"]);
  });
});
