import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import type { Request } from "express";
import { LicenseService } from "./license.service";

export const LICENSE_EXPIRED = "LICENSE_EXPIRED";
const READ_ONLY_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Global guard: once the license has expired the system is read-only (sign-in and sign-out still work). */
@Injectable()
export class LicenseGuard implements CanActivate {
  constructor(private readonly license: LicenseService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (READ_ONLY_METHODS.has(req.method)) return true;
    if (req.path.startsWith("/api/v1/auth/")) return true;
    if (!this.license.isExpired()) return true;
    throw new ForbiddenException({ code: LICENSE_EXPIRED, message: "The license has expired. The system is read-only until it is renewed." });
  }
}
