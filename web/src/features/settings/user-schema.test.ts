import { describe, expect, it } from "vitest";
import { editUserSchema, newUserSchema, ownUsernameSchema, resetPasswordSchema } from "./user-schema";

const base = { username: "staff001", fullName: "Staff Person", userType: 3 as const, password: "Temp#1234a" };

describe("newUserSchema", () => {
  it("accepts an admin or user with a good password", () => {
    expect(newUserSchema.safeParse(base).success).toBe(true);
    expect(newUserSchema.safeParse({ ...base, userType: 2 }).success).toBe(true);
  });
  it("needs a good temporary password for every type, super admins included", () => {
    expect(newUserSchema.safeParse({ ...base, password: "" }).success).toBe(false);
    expect(newUserSchema.safeParse({ ...base, userType: 1, password: "" }).success).toBe(false);
    expect(newUserSchema.safeParse({ ...base, userType: 1 }).success).toBe(true);
  });
  it.each(["abc", "1staff", "staff name", "a".repeat(21)])("rejects username %j", (username) =>
    expect(newUserSchema.safeParse({ ...base, username }).success).toBe(false),
  );
  it("rejects a weak password and an unknown type", () => {
    expect(newUserSchema.safeParse({ ...base, password: "onlyletters" }).success).toBe(false);
    expect(newUserSchema.safeParse({ ...base, userType: 4 }).success).toBe(false);
  });
});

describe("ownUsernameSchema", () => {
  it("uses the login rule", () => {
    expect(ownUsernameSchema.safeParse({ username: "mynewname" }).success).toBe(true);
    for (const username of ["abc", "1abcde", "my name1"]) expect(ownUsernameSchema.safeParse({ username }).success).toBe(false);
  });
});

describe("editUserSchema and resetPasswordSchema", () => {
  it("edits name, type and active flag", () => {
    expect(editUserSchema.safeParse({ username: "newname1", fullName: "A B", userType: 2, isActive: false }).success).toBe(true);
    expect(editUserSchema.safeParse({ username: "newname1", fullName: "A", userType: 2, isActive: true }).success).toBe(false);
    expect(editUserSchema.safeParse({ username: "ab", fullName: "A B", userType: 2, isActive: true }).success).toBe(false);
  });
  it("a reset needs a good temporary password", () => {
    expect(resetPasswordSchema.safeParse({ password: "Fresh#54321" }).success).toBe(true);
    expect(resetPasswordSchema.safeParse({ password: "short" }).success).toBe(false);
  });
});
