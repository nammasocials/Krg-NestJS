// Set before AppModule is imported: ConfigModule reads process.env when the module is created.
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

import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { AppModule } from "../app.module";
import { configureApp } from "../app.setup";
import { LicenseService } from "../license/license.service";

const OID = "64b7f0c2a1b2c3d4e5f60718";

describe("users, user types, forced password change and access (mock database)", () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  const api = (method: "get" | "post" | "patch" | "put" | "delete", path: string, token: string | null, body?: object) => {
    const r = http()[method](`/api/v1${path}`);
    if (token) r.set("Authorization", `Bearer ${token}`);
    return body ? r.send(body) : r;
  };
  const login = async (username: string, password: string) => {
    const res = await http().post("/api/v1/auth/login").send({ username, password }).expect(200);
    return { token: res.body.data.accessToken as string, user: res.body.data.user, cookie: res.headers["set-cookie"] };
  };
  const create = async (token: string, over: Record<string, unknown>) => {
    const res = await api("post", "/users", token, { fullName: "Some Person", password: "Temp#1234a", ...over }).expect(201);
    return res.body.data as { id: string; username: string };
  };
  const settle = async (username: string, temp: string, final: string) => {
    const first = await login(username, temp);
    await api("post", "/auth/change-password", first.token, { currentPassword: temp, newPassword: final }).expect(200);
    return login(username, final);
  };

  let sa: string; // super admin
  let admin: string;
  let staff: string;
  let adminId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    sa = (await login("admin", "AdminPass#1")).token;
    adminId = (await create(sa, { username: "manager1", userType: 2 })).id;
    await create(sa, { username: "staff001", userType: 3 });
    admin = (await settle("manager1", "Temp#1234a", "Manager#2026")).token;
    staff = (await settle("staff001", "Temp#1234a", "Staff#20261")).token;
  }, 300_000);

  afterAll(async () => {
    await app.close();
  }, 60_000);

  describe("first-login password change", () => {
    it("a new user is flagged and can only use /auth/* until the password is changed", async () => {
      const u = await create(sa, { username: "newbie01", userType: 3 });
      expect(u).toMatchObject({ username: "newbie01" });
      const s = await login("newbie01", "Temp#1234a");
      expect(s.user).toMatchObject({ role: "USER", mustChangePassword: true });

      const blocked = await api("get", "/customers", s.token).expect(403);
      expect(blocked.body.code).toBe("PASSWORD_CHANGE_REQUIRED");
      await api("get", "/auth/me", s.token).expect(200);

      const changed = await api("post", "/auth/change-password", s.token, { currentPassword: "Temp#1234a", newPassword: "Chosen#9876" }).expect(200);
      expect(changed.body.data.user.mustChangePassword).toBe(false);
      await api("get", "/customers", changed.body.data.accessToken).expect(200);
      await http().post("/api/v1/auth/login").send({ username: "newbie01", password: "Temp#1234a" }).expect(401);
      await login("newbie01", "Chosen#9876");
    });

    it("refuses a wrong current password, a weak or unchanged password, or one containing the username", async () => {
      await create(sa, { username: "picky001", userType: 3 });
      const { token } = await login("picky001", "Temp#1234a");
      const change = (currentPassword: string, newPassword: string) => api("post", "/auth/change-password", token, { currentPassword, newPassword });
      await change("Wrong#1234", "Chosen#9876").expect(401);
      expect((await change("Temp#1234a", "short1").expect(400)).body.data.errors[0]).toMatch(/^newPassword/);
      await change("Temp#1234a", "onlyletters").expect(400);
      await change("Temp#1234a", "Temp#1234a").expect(400);
      await change("Temp#1234a", "picky001Pass1").expect(400);
    });

    it("a super admin can change their own password too (and is forced to when it is the default)", async () => {
      await create(sa, { username: "second00", userType: 1 });
      const s = await login("second00", "Temp#1234a");
      expect(s.user).toMatchObject({ role: "SUPER_ADMIN", mustChangePassword: true });
      await api("get", "/customers", s.token).expect(403);
      await api("post", "/auth/change-password", s.token, { currentPassword: "Temp#1234a", newPassword: "Another#123" }).expect(200);
      await login("second00", "Another#123");
    });

    it("an admin reset forces another change and signs the person out everywhere", async () => {
      const u = await create(sa, { username: "reset001", userType: 3 });
      const first = await settle("reset001", "Temp#1234a", "Mine#98765");
      await api("post", `/users/${u.id}/reset-password`, admin, { password: "Fresh#54321" }).expect(200);
      const refresh = await http().post("/api/v1/auth/refresh").set("Cookie", first.cookie).expect(401);
      expect(refresh.body.code).toBe("UNAUTHORIZED");
      const s = await login("reset001", "Fresh#54321");
      expect(s.user.mustChangePassword).toBe(true);
    });
  });

  describe("user management rules", () => {
    it("lists users for every type, without hashes", async () => {
      for (const t of [sa, admin, staff]) {
        const res = await api("get", "/users", t).expect(200);
        expect(res.body.data.length).toBeGreaterThanOrEqual(3);
        expect(JSON.stringify(res.body.data)).not.toMatch(/passwordHash|argon2/);
      }
      const row = (await api("get", "/users", sa)).body.data.find((u: { username: string }) => u.username === "admin");
      expect(row).toMatchObject({ userType: 1, role: "SUPER_ADMIN", isActive: true });
      expect(row.c_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(row.c_time).toMatch(/^\d{2}:\d{2}:\d{2}$/);
    });

    it("a user (type 3) cannot add or change anyone", async () => {
      await api("post", "/users", staff, { username: "intruder1", fullName: "X Y", userType: 3, password: "Temp#1234a" }).expect(403);
      await api("patch", `/users/${adminId}`, staff, { isActive: false }).expect(403);
      await api("post", `/users/${adminId}/reset-password`, staff, { password: "Temp#1234a" }).expect(403);
    });

    it("an admin can add admins and users but not super admins", async () => {
      await create(admin, { username: "byadmin1", userType: 3 });
      await create(admin, { username: "byadmin2", userType: 2 });
      await api("post", "/users", admin, { username: "bysuper1", fullName: "X Y", userType: 1, password: "Temp#1234a" }).expect(403);
    });

    it("an admin cannot touch a super admin, and cannot promote anyone to one", async () => {
      const users = (await api("get", "/users", sa)).body.data as { id: string; username: string }[];
      const saRow = users.find((u) => u.username === "admin")!;
      const staffRow = users.find((u) => u.username === "staff001")!;
      await api("patch", `/users/${saRow.id}`, admin, { fullName: "Hacked Name" }).expect(403);
      await api("post", `/users/${saRow.id}/reset-password`, admin, { password: "Temp#1234a" }).expect(403);
      await api("patch", `/users/${staffRow.id}`, admin, { userType: 1 }).expect(403);
    });

    it("a super admin can add another super admin and reset any password, an admin cannot reset a super admin", async () => {
      const u = await create(sa, { username: "second01", fullName: "Second Owner", userType: 1 });
      const s = await login("second01", "Temp#1234a");
      expect(s.user).toMatchObject({ role: "SUPER_ADMIN", mustChangePassword: true });
      await api("post", `/users/${u.id}/reset-password`, sa, { password: "Temp#1234b" }).expect(200);
      await api("post", `/users/${u.id}/reset-password`, admin, { password: "Temp#1234c" }).expect(403);
      await login("second01", "Temp#1234b");
    });

    it("a user must have a password: creating one without it is refused", async () => {
      await api("post", "/users", sa, { username: "nopass001", fullName: "No Pass", userType: 1 }).expect(400);
    });

    it("only a super admin can change another person's username; everyone can change their own", async () => {
      const rows = (await api("get", "/users", sa)).body.data as { id: string; username: string }[];
      const staffRow = rows.find((u) => u.username === "staff001")!;
      await api("patch", `/users/${staffRow.id}`, admin, { username: "renamed01" }).expect(403);
      const renamed = await api("patch", `/users/${staffRow.id}`, sa, { username: "renamed01" }).expect(200);
      expect(renamed.body.data.username).toBe("renamed01");
      await api("patch", `/users/${staffRow.id}`, sa, { username: "manager1" }).expect(409);

      // everyone renames themselves (staff = type 3, admin = type 2)
      const own = await api("patch", "/users/me/username", staff, { username: "staffnew1" }).expect(200);
      expect(own.body.data.username).toBe("staffnew1");
      await api("patch", "/users/me/username", staff, { username: "manager1" }).expect(409);
      await api("patch", "/users/me/username", staff, { username: "x" }).expect(400);
      await api("patch", "/users/me/username", admin, { username: "manager2" }).expect(200);
      await login("staffnew1", "Staff#20261");
      await http().post("/api/v1/auth/login").send({ username: "staff001", password: "Staff#20261" }).expect(401);
      await api("patch", "/users/me/username", staff, { username: "staff001" }).expect(200); // back, so later tests keep their names
      await api("patch", "/users/me/username", admin, { username: "manager1" }).expect(200);
    });

    it("keeps at least one active super admin, and you cannot demote or deactivate yourself", async () => {
      const users = (await api("get", "/users", sa)).body.data as { id: string; username: string; userType: number; isActive: boolean }[];
      const supers = users.filter((u) => u.userType === 1 && u.isActive);
      expect(supers.length).toBeGreaterThanOrEqual(2); // admin + second01 from the test above
      const me = users.find((u) => u.username === "admin")!;
      await api("patch", `/users/${me.id}`, sa, { isActive: false }).expect(400);
      await api("patch", `/users/${me.id}`, sa, { userType: 2 }).expect(400);

      // deactivate the other one, then try to deactivate the last one through that other (still active) account
      const other = users.find((u) => u.username === "second01")!;
      await api("patch", `/users/${other.id}`, sa, { isActive: false }).expect(200);
      const lastOne = (await login("admin", "AdminPass#1")).token;
      const res = await api("patch", `/users/${me.id}`, lastOne, { userType: 2 });
      expect([400, 409]).toContain(res.status); // refused (self-change comes first); never succeeds
      await api("patch", `/users/${other.id}`, sa, { isActive: true }).expect(200);
    });

    it("rejects a duplicate username (any case), bad input and unknown ids", async () => {
      const dup = await api("post", "/users", sa, { username: "STAFF001", fullName: "Dup Licate", userType: 3, password: "Temp#1234a" }).expect(409);
      expect(dup.body.code).toBe("USERNAME_EXISTS");
      await api("post", "/users", sa, { username: "ab", fullName: "X", userType: 9, password: "weak" }).expect(400);
      await api("post", "/users", sa, { username: "nopass001", fullName: "No Pass", userType: 3 }).expect(400);
      await api("patch", `/users/${OID}`, sa, { isActive: false }).expect(404);
      await api("patch", "/users/not-an-id", sa, { isActive: false }).expect(404);
    });

    it("deactivating a user blocks their sign-in", async () => {
      const u = await create(sa, { username: "gone0001", userType: 3 });
      await api("patch", `/users/${u.id}`, admin, { isActive: false }).expect(200);
      await http().post("/api/v1/auth/login").send({ username: "gone0001", password: "Temp#1234a" }).expect(401);
    });

    it("writes audit rows without any password", async () => {
      const res = await api("get", "/dashboard/activity?limit=50", sa).expect(200);
      expect(JSON.stringify(res.body.data)).not.toMatch(/Temp#1234a|Fresh#54321|passwordHash/);
    });
  });

  describe("access matrix", () => {
    const cases: [string, "delete" | "post" | "put", string][] = [
      ["delete a customer", "delete", `/customers/${OID}`],
      ["delete a product", "delete", `/products/${OID}`],
      ["cancel an invoice", "post", `/invoices/${OID}/cancel`],
      ["remove an e-way bill", "delete", `/invoices/${OID}/eway-bill`],
      ["save business details", "put", "/settings/business-profile"],
    ];
    it.each(cases)("a user (type 3) cannot %s", async (_n, method, path) => {
      const res = await api(method, path, staff, {});
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/permission/);
    });
    it.each(cases)("an admin passes the role check to %s (fails later, on the data)", async (_n, method, path) => {
      const res = await api(method, path, admin, {});
      expect(res.status).not.toBe(403);
    });
    it("a user can still view and create/edit data", async () => {
      await api("get", "/customers", staff).expect(200);
      await api("get", "/products", staff).expect(200);
      await api("get", "/invoices", staff).expect(200);
      await api("get", "/settings/license", staff).expect(200);
      expect((await api("post", "/customers", staff, {})).status).toBe(400); // allowed, but the empty body is invalid
      expect((await api("post", "/invoices", staff, {})).status).toBe(400);
      expect((await api("post", "/products", staff, {})).status).toBe(400);
    });
  });

  describe("license expiry (read-only mode)", () => {
    it("blocks every change but not reading or signing in once expired", async () => {
      const spy = jest.spyOn(app.get(LicenseService), "isExpired").mockReturnValue(true);
      try {
        const res = await api("post", "/customers", sa, {}).expect(403);
        expect(res.body.code).toBe("LICENSE_EXPIRED");
        await api("patch", `/users/${adminId}`, sa, { fullName: "Changed Name" }).expect(403);
        await api("get", "/customers", sa).expect(200);
        await login("admin", "AdminPass#1");
      } finally {
        spy.mockRestore();
      }
      await api("post", "/customers", sa, {}).expect(400); // back to normal
    });

    it("GET /settings/license shows dates and status, never the password", async () => {
      const res = await api("get", "/settings/license", staff).expect(200);
      expect(res.body.data).toMatchObject({ status: "ACTIVE", development: true });
      expect(JSON.stringify(res.body.data)).not.toContain("AdminPass");
    });
  });
});
