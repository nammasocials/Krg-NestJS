import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import type { AuthenticatedRequest } from "./auth-user";

export const PASSWORD_CHANGE_REQUIRED = "PASSWORD_CHANGE_REQUIRED";

/** Global guard, after `JwtAuthGuard`: until the person has chosen their own password only /auth/* works. */
@Injectable()
export class PasswordChangeGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.user?.mustChangePassword) return true;
    if (req.path.startsWith("/api/v1/auth/")) return true;
    throw new ForbiddenException({ code: PASSWORD_CHANGE_REQUIRED, message: "You must choose a new password before continuing." });
  }
}
