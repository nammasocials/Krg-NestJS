import type { Role } from "./auth.types";

/**
 * What each kind of person may do. The API enforces the same table (api `@Roles(...)`); this only decides
 * what to show, so a button is never offered that would be refused.
 * Rows of the access matrix in docs/03-database-design.md section 7.
 */
export type Action =
  | "customer.delete"
  | "product.delete"
  | "invoice.cancel"
  | "invoice.ewayBillRemove"
  | "report.audit"
  | "settings.edit"
  | "users.manage"
  | "users.manageSuperAdmin";

const ADMINS: Role[] = ["SUPER_ADMIN", "ADMIN"];

const RULES: Record<Action, readonly Role[]> = {
  "customer.delete": ADMINS,
  "product.delete": ADMINS,
  "invoice.cancel": ADMINS,
  "invoice.ewayBillRemove": ADMINS,
  "report.audit": ADMINS,
  "settings.edit": ADMINS,
  "users.manage": ADMINS,
  "users.manageSuperAdmin": ["SUPER_ADMIN"],
};

export function can(role: Role | undefined, action: Action): boolean {
  return role !== undefined && RULES[action].includes(role);
}

/** Which user types a person may create or edit. */
export function manageableTypes(role: Role | undefined): (1 | 2 | 3)[] {
  if (role === "SUPER_ADMIN") return [1, 2, 3];
  if (role === "ADMIN") return [2, 3];
  return [];
}
