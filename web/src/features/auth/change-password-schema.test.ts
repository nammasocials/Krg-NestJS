import { describe, expect, it } from "vitest";
import { changePasswordSchema, NEW_PASSWORD_PATTERN } from "./change-password-schema";

const ok = { currentPassword: "Temp#1234a", newPassword: "Chosen#9876", confirmPassword: "Chosen#9876" };
const problems = (patch: object) => {
  const r = changePasswordSchema.safeParse({ ...ok, ...patch });
  return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
};

describe("changePasswordSchema", () => {
  it("accepts a good change", () => expect(problems({})).toEqual([]));
  it.each(["short1", "onlyletters", "12345678", " Leading1pass", "Trailing1pass ", "x".repeat(101) + "1"])("rejects %j", (p) =>
    expect(NEW_PASSWORD_PATTERN.test(p)).toBe(false),
  );
  it.each(["Chosen#9876", "abcdefg1", "A1" + "x".repeat(98)])("accepts %j", (p) => expect(NEW_PASSWORD_PATTERN.test(p)).toBe(true));
  it("needs the current password", () => expect(problems({ currentPassword: "" })).toContain("currentPassword"));
  it("must differ from the current password", () => expect(problems({ newPassword: "Temp#1234a", confirmPassword: "Temp#1234a" })).toContain("newPassword"));
  it("must be typed twice the same", () => expect(problems({ confirmPassword: "Other#12345" })).toContain("confirmPassword"));
});
