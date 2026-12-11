import { UnauthorizedException, type ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { envSchema } from "../config/env.schema";
import { JwtAuthGuard } from "./jwt-auth.guard";

const OLD = "o".repeat(40);
const NEW = "n".repeat(40);

const guard = (current: string, previous?: string) =>
  new JwtAuthGuard(
    new Reflector(),
    new JwtService({ secret: current }),
    { get: (key: string) => (key === "JWT_ACCESS_SECRET_PREVIOUS" ? previous : undefined) } as never,
  );
const ctx = (token: string) => {
  const req: { headers: Record<string, string>; user?: unknown } = { headers: { authorization: `Bearer ${token}` } };
  return { req, context: { getHandler: () => function handler() {}, getClass: () => class Controller {}, switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext };
};
const sign = (secret: string) => new JwtService({ secret }).signAsync({ sub: "abc", role: "ADMIN" }, { expiresIn: 60 });

describe("JWT secret rotation", () => {
  it("accepts a token signed with the current secret", async () => {
    const { req, context } = ctx(await sign(NEW));
    await expect(guard(NEW, OLD).canActivate(context)).resolves.toBe(true);
    expect(req.user).toEqual({ id: "abc", role: "ADMIN", mustChangePassword: false });
  });
  it("accepts a token signed with the previous secret while it is configured", async () => {
    await expect(guard(NEW, OLD).canActivate(ctx(await sign(OLD)).context)).resolves.toBe(true);
  });
  it("refuses the old secret once the previous one is removed", async () => {
    await expect(guard(NEW).canActivate(ctx(await sign(OLD)).context)).rejects.toThrow(UnauthorizedException);
  });
  it("refuses a token signed with any other secret", async () => {
    await expect(guard(NEW, OLD).canActivate(ctx(await sign("x".repeat(40))).context)).rejects.toThrow(UnauthorizedException);
  });
});

describe("JWT_ACCESS_SECRET_PREVIOUS setting", () => {
  const base = { JWT_ACCESS_SECRET: NEW, SEED_ADMIN_PASSWORD: "" };
  it("is optional, and blank counts as unset", () => {
    expect(envSchema.safeParse(base).success).toBe(true);
    expect(envSchema.safeParse({ ...base, JWT_ACCESS_SECRET_PREVIOUS: "" }).success).toBe(true);
  });
  it("must be long enough and different from the current secret", () => {
    expect(envSchema.safeParse({ ...base, JWT_ACCESS_SECRET_PREVIOUS: OLD }).success).toBe(true);
    expect(envSchema.safeParse({ ...base, JWT_ACCESS_SECRET_PREVIOUS: "short" }).success).toBe(false);
    expect(envSchema.safeParse({ ...base, JWT_ACCESS_SECRET_PREVIOUS: NEW }).success).toBe(false);
  });
});
