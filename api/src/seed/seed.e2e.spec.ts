import { INestApplication } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { getModelToken } from "@nestjs/mongoose";
import { Test } from "@nestjs/testing";
import type { Model } from "mongoose";
import { AuthModule } from "../auth/auth.module";
import { PasswordService } from "../auth/password.service";
import { validateEnv } from "../config/env.schema";
import { DatabaseModule } from "../database/database.module";
import { LicenseModule } from "../license/license.module";
import { User } from "../users/user.schema";
import { UsersModule } from "../users/users.module";
import { SeedModule } from "./seed.module";
import { SeedService } from "./seed.service";

const baseEnv = {
  NODE_ENV: "test",
  DB_MODE: "mock",
  MOCK_DB_PATH: "",
  JWT_ACCESS_SECRET: "x".repeat(32),
  ARGON2_MEMORY_KIB: "1024",
  ARGON2_TIME_COST: "1",
};

async function boot(extra: Record<string, string>) {
  const env = validateEnv({ ...baseEnv, ...extra });
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }),
      DatabaseModule,
      LicenseModule,
      UsersModule,
      AuthModule,
      SeedModule,
    ],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init(); // mock mode: the seed already ran once during bootstrap
  return app;
}

describe("admin seed (mock database)", () => {
  const apps: INestApplication[] = [];
  let out: jest.SpyInstance;

  beforeEach(() => {
    out = jest.spyOn(process.stdout, "write").mockImplementation(() => true);
  });
  afterEach(() => out.mockRestore());
  afterAll(async () => {
    await Promise.all(apps.map((a) => a.close()));
  }, 60_000);

  const printed = () => out.mock.calls.map((c) => String(c[0])).join("");

  it("creates a super admin with the configured password (no forced change)", async () => {
    const app = await boot({ SEED_ADMIN_USERNAME: "owner1", SEED_ADMIN_PASSWORD: "ChosenPass#1" });
    apps.push(app);

    const users = app.get<Model<User>>(getModelToken(User.name));
    const all = await users.find().select("+passwordHash").lean();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ username: "owner1", userType: 1, isActive: true, mustChangePassword: false });
    expect(all[0].passwordHash).toMatch(/^\$argon2id\$/);
    expect(all[0].c_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(await app.get(PasswordService).verify("ChosenPass#1", all[0].passwordHash)).toMatchObject({ valid: true });
    expect(printed()).not.toContain("ChosenPass#1");
  }, 300_000);

  it("is idempotent: running again changes nothing", async () => {
    const app = apps[0];
    const users = app.get<Model<User>>(getModelToken(User.name));
    const before = await users.find().select("+passwordHash").lean();

    expect(await app.get(SeedService).run()).toEqual({ created: false });
    expect(await app.get(SeedService).run()).toEqual({ created: false });

    const after = await users.find().select("+passwordHash").lean();
    expect(after).toEqual(before);
  });

  it("with ensure, adds the named super admin when other users exist but that name does not (db:seed)", async () => {
    const app = apps[0];
    const users = app.get<Model<User>>(getModelToken(User.name));
    expect(await app.get(SeedService).run({ ensure: true })).toEqual({ created: false }); // owner1 exists
    expect(await users.countDocuments()).toBe(1);

    await users.updateOne({ username: "owner1" }, { username: "someoneelse" });
    expect(await app.get(SeedService).run({ ensure: true })).toMatchObject({ created: true, username: "owner1" });
    expect(await users.countDocuments()).toBe(2);
    expect(await app.get(SeedService).run({ ensure: true })).toEqual({ created: false });
    await users.deleteOne({ username: "someoneelse" });
  });

  it("without a configured password the first super admin is admin / admin and must change it at first sign-in", async () => {
    const app = await boot({});
    apps.push(app);
    const users = app.get<Model<User>>(getModelToken(User.name));
    const row = await users.findOne({ username: "admin" }).select("+passwordHash").lean();
    expect(row).toMatchObject({ userType: 1, mustChangePassword: true });
    expect(await app.get(PasswordService).verify("admin", row!.passwordHash)).toMatchObject({ valid: true });
    expect(printed()).not.toContain("admin"); // nothing is printed to stdout any more
  }, 300_000);
});
