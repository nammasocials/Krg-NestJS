import type { Request } from "express";
import type { Role } from "../users/roles";

/** What the access token proves. The role is as of sign-in/refresh (at most one access-token lifetime old). */
export interface AuthUser {
  id: string;
  role: Role;
  /** From the access token: true until the person has chosen their own password. */
  mustChangePassword?: boolean;
}

export type AuthenticatedRequest = Request & { user?: AuthUser };
