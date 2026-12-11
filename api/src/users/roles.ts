/** Stored in `users.userType` and in the `userTypes` collection. Same numbers as the web app (web/src/lib/auth/user-types.ts). */
export const USER_TYPE = { SUPER_ADMIN: 1, ADMIN: 2, USER: 3 } as const;
export type UserTypeCode = (typeof USER_TYPE)[keyof typeof USER_TYPE];
export const USER_TYPE_CODES: readonly UserTypeCode[] = [1, 2, 3];

/** Names used in code, tokens and API responses; the number is what the database stores. */
export const ROLES = ["SUPER_ADMIN", "ADMIN", "USER"] as const;
export type Role = (typeof ROLES)[number];

export const roleOf = (type: number): Role => ROLES[type - 1] ?? "USER";
export const userTypeOf = (role: Role): UserTypeCode => USER_TYPE[role];

/** Default rows of the `userTypes` collection (created by a migration on first deployment). */
export const USER_TYPE_ROWS = [
  { _id: 1, name: "SUPER_ADMIN", label: "Super admin", description: "Everything except the license" },
  { _id: 2, name: "ADMIN", label: "Admin", description: "Everything including settings and user management (not super admins)" },
  { _id: 3, name: "USER", label: "User", description: "Create, view and edit products, customers and invoices; no delete or cancel; settings read-only" },
] as const;

/** Same rule as the web login form (web/src/features/auth/login-schema.ts). */
export const USERNAME_PATTERN = /^[A-Za-z][A-Za-z0-9]{4,19}$/;
