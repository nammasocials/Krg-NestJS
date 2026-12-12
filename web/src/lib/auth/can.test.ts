import { describe, expect, it } from "vitest";
import { can, manageableTypes, type Action } from "./can";

const ACTIONS: Action[] = ["customer.delete", "product.delete", "invoice.cancel", "invoice.ewayBillRemove", "report.audit", "settings.edit", "users.manage", "users.manageSuperAdmin"];

describe("can", () => {
  it("a user (type 3) can do none of the restricted things", () => {
    for (const a of ACTIONS) expect(can("USER", a)).toBe(false);
  });
  it("an admin can do all but manage super admins", () => {
    for (const a of ACTIONS) expect(can("ADMIN", a)).toBe(a !== "users.manageSuperAdmin");
  });
  it("a super admin can do everything", () => {
    for (const a of ACTIONS) expect(can("SUPER_ADMIN", a)).toBe(true);
  });
  it("nobody is allowed before the role is known", () => {
    for (const a of ACTIONS) expect(can(undefined, a)).toBe(false);
  });
  it("manageable user types follow the same rule", () => {
    expect(manageableTypes("SUPER_ADMIN")).toEqual([1, 2, 3]);
    expect(manageableTypes("ADMIN")).toEqual([2, 3]);
    expect(manageableTypes("USER")).toEqual([]);
    expect(manageableTypes(undefined)).toEqual([]);
  });
});
