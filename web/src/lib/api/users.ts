import type { ApiClient } from "./client";
import type { Role } from "@/lib/auth/auth.types";
import type { UserTypeCode } from "@/lib/auth/user-types";

export interface UserRow {
  id: string;
  username: string;
  fullName: string;
  userType: UserTypeCode;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
  c_date: string;
  c_time: string;
  lastLoginAt: string | null;
}

export interface NewUser {
  username: string;
  fullName: string;
  userType: UserTypeCode;
  /** Temporary password; the person must change it at first sign-in. */
  password: string;
}

export interface LicenseInfo {
  createdAt: string;
  expiresAt: string;
  daysLeft: number;
  status: "ACTIVE" | "EXPIRING" | "EXPIRED";
  development: boolean;
}

export function createUsersApi(client: Pick<ApiClient, "request">) {
  return {
    list: () => client.request<UserRow[]>("/users"),
    create: (input: NewUser) => client.request<UserRow>("/users", { method: "POST", body: input }),
    update: (id: string, changes: { username?: string; fullName?: string; userType?: UserTypeCode; isActive?: boolean }) =>
      client.request<UserRow>(`/users/${id}`, { method: "PATCH", body: changes }),
    /** Any signed-in user may rename themselves. */
    changeOwnUsername: (username: string) => client.request<UserRow>("/users/me/username", { method: "PATCH", body: { username } }),
    resetPassword: (id: string, password: string) =>
      client.request<UserRow>(`/users/${id}/reset-password`, { method: "POST", body: { password } }),
    license: () => client.request<LicenseInfo>("/settings/license"),
  };
}

export type UsersApi = ReturnType<typeof createUsersApi>;
