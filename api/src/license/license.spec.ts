import { ForbiddenException, type ExecutionContext } from "@nestjs/common";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LicenseError, decryptLicense, encryptLicense } from "./license-file";
import { LicenseGuard } from "./license.guard";
import { LicenseService } from "./license.service";

const payload = { createdAt: "2026-01-01", expiresAt: "2027-01-31" };
const PASS = "licensepass1";

describe("license file", () => {
  it("round-trips", () => {
    const text = encryptLicense(payload, PASS);
    expect(text.startsWith("KRG-LICENSE-1\n")).toBe(true);
    expect(decryptLicense(text, PASS)).toEqual(payload);
  });

  it("gives different text each time (random salt and iv)", () => {
    expect(encryptLicense(payload, PASS)).not.toEqual(encryptLicense(payload, PASS));
  });

  it("refuses a wrong passphrase", () => {
    expect(() => decryptLicense(encryptLicense(payload, PASS), "wrongpass1")).toThrow(LicenseError);
  });

  it("detects edited content", () => {
    const lines = encryptLicense(payload, PASS).split("\n");
    const i = 2;
    lines[i] = (lines[i][0] === "A" ? "B" : "A") + lines[i].slice(1);
    expect(() => decryptLicense(lines.join("\n"), PASS)).toThrow(/wrong, or the file was changed/);
  });

  it("refuses files that are not licenses", () => {
    expect(() => decryptLicense("hello", PASS)).toThrow(/not a license/);
  });

  it("drops a super admin password found in a file made by an earlier version", () => {
    const old = encryptLicense({ ...payload, superAdminPassword: "Sup3r#Secret" } as never, PASS);
    expect(decryptLicense(old, PASS)).toEqual(payload);
  });

  it("validates dates and passphrase length", () => {
    expect(() => encryptLicense({ ...payload, expiresAt: "2025-12-31" }, PASS)).toThrow(/expires before/);
    expect(() => encryptLicense({ ...payload, expiresAt: "2027-02-30" }, PASS)).toThrow(LicenseError);
    expect(() => encryptLicense(payload, "short")).toThrow(LicenseError);
  });
});

describe("LicenseService and guard", () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "krg-lic-"));
    writeFileSync(join(dir, "ok.lic"), encryptLicense(payload, PASS));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const service = (env: Record<string, string | undefined>) =>
    new LicenseService({ get: (k: string) => env[k] } as never);

  it("loads a real license", () => {
    const s = service({ LICENSE_FILE: join(dir, "ok.lic"), LICENSE_PASSPHRASE: PASS, DB_MODE: "real" });
    s.onModuleInit();
    expect(s.info().development).toBe(false);
  });

  it("refuses to start without the passphrase, with a wrong one, or without a file in real mode", () => {
    const base = { LICENSE_FILE: join(dir, "ok.lic"), DB_MODE: "real" };
    expect(() => service(base).onModuleInit()).toThrow(/LICENSE_PASSPHRASE is not set/);
    expect(() => service({ ...base, LICENSE_PASSPHRASE: "wrongpass1" }).onModuleInit()).toThrow(/Cannot open the license/);
    expect(() => service({ LICENSE_FILE: join(dir, "none.lic"), DB_MODE: "real" }).onModuleInit()).toThrow(/not found/);
  });

  it("uses a development stand-in only with the mock database", () => {
    const s = service({ LICENSE_FILE: join(dir, "none.lic"), DB_MODE: "mock" });
    s.onModuleInit();
    expect(s.info().development).toBe(true);
    expect(s.info().status).toBe("ACTIVE");
  });

  it("computes days left and status in India time (valid through the expiry day)", () => {
    const s = service({ LICENSE_FILE: join(dir, "ok.lic"), LICENSE_PASSPHRASE: PASS, DB_MODE: "real" });
    s.onModuleInit();
    expect(s.info(new Date("2026-06-01T00:00:00Z")).status).toBe("ACTIVE");
    expect(s.info(new Date("2027-01-10T00:00:00Z"))).toMatchObject({ daysLeft: 21, status: "EXPIRING" });
    expect(s.info(new Date("2027-01-31T10:00:00Z"))).toMatchObject({ daysLeft: 0, status: "EXPIRING" });
    // 20:00 UTC on the 31st is already 1 February in India
    expect(s.info(new Date("2027-01-31T20:00:00Z"))).toMatchObject({ daysLeft: -1, status: "EXPIRED" });
  });

  describe("guard", () => {
    const ctx = (method: string, path: string) =>
      ({ switchToHttp: () => ({ getRequest: () => ({ method, path }) }) }) as unknown as ExecutionContext;
    const guard = (expired: boolean) => new LicenseGuard({ isExpired: () => expired } as never);

    it("lets everything through while valid", () => {
      expect(guard(false).canActivate(ctx("POST", "/api/v1/invoices"))).toBe(true);
    });
    it("when expired: reads and sign-in/out pass, changes are refused with LICENSE_EXPIRED", () => {
      const g = guard(true);
      expect(g.canActivate(ctx("GET", "/api/v1/invoices"))).toBe(true);
      expect(g.canActivate(ctx("POST", "/api/v1/auth/login"))).toBe(true);
      expect(() => g.canActivate(ctx("POST", "/api/v1/invoices"))).toThrow(ForbiddenException);
      expect(() => g.canActivate(ctx("PATCH", "/api/v1/products/1"))).toThrow(ForbiddenException);
      expect(() => g.canActivate(ctx("DELETE", "/api/v1/customers/1"))).toThrow(ForbiddenException);
    });
  });
});
