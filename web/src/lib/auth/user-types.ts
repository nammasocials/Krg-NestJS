import type { Role } from "./auth.types";

/** Same numbers as the API (api/src/users/roles.ts) and the `userTypes` collection. */
export const USER_TYPE = { SUPER_ADMIN: 1, ADMIN: 2, USER: 3 } as const;
export type UserTypeCode = (typeof USER_TYPE)[keyof typeof USER_TYPE];

export const ROLE_LABEL: Record<Role, string> = { SUPER_ADMIN: "Super admin", ADMIN: "Admin", USER: "User" };

export const USER_TYPE_OPTIONS: { code: UserTypeCode; role: Role; label: string }[] = [
  { code: 1, role: "SUPER_ADMIN", label: "Super admin" },
  { code: 2, role: "ADMIN", label: "Admin" },
  { code: 3, role: "USER", label: "User" },
];

export const roleOfType = (type: number): Role => USER_TYPE_OPTIONS.find((o) => o.code === type)?.role ?? "USER";
