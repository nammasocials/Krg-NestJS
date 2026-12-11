import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Env } from "../config/env.schema";
import { todayIst } from "../invoices/fy";
import { LicenseError, type LicensePayload, decryptLicense } from "./license-file";

export type LicenseStatus = "ACTIVE" | "EXPIRING" | "EXPIRED";

export interface LicenseInfo {
  createdAt: string;
  expiresAt: string;
  daysLeft: number;
  status: LicenseStatus;
  /** True when there is no license file (mock database only): a development stand-in is in use. */
  development: boolean;
}

export const EXPIRING_DAYS = 30;
const DEV_EXPIRY = "2099-12-31";
const dayNumber = (d: string) => Math.floor(Date.parse(`${d}T00:00:00.000Z`) / 86_400_000);

/** Reads the encrypted license (created and expiry dates) once at start. */
@Injectable()
export class LicenseService implements OnModuleInit {
  private readonly logger = new Logger(LicenseService.name);
  private payload!: LicensePayload;
  private development = false;

  constructor(private readonly config: ConfigService<Env, true>) {}

  onModuleInit() {
    const file = resolve(this.config.get("LICENSE_FILE", { infer: true }));
    const passphrase = this.config.get("LICENSE_PASSPHRASE", { infer: true });

    if (existsSync(file)) {
      if (!passphrase) throw new Error(`License file found at ${file} but LICENSE_PASSPHRASE is not set.`);
      try {
        this.payload = decryptLicense(readFileSync(file, "utf8"), passphrase);
      } catch (err) {
        if (err instanceof LicenseError) throw new Error(`Cannot open the license (${file}): ${err.message}`);
        throw err;
      }
      this.logger.log(`License loaded: valid until ${this.payload.expiresAt}`);
      return;
    }

    if (this.config.get("DB_MODE", { infer: true }) === "mock") {
      // Development only (the mock database is refused in production): no license file needed.
      this.payload = { createdAt: todayIst(), expiresAt: DEV_EXPIRY };
      this.development = true;
      this.logger.warn("No license file: using the development stand-in (mock database only)");
      return;
    }
    throw new Error(`License file not found at ${file}. Create one with "pnpm license:create" and set LICENSE_FILE and LICENSE_PASSPHRASE.`);
  }

  info(now: Date = new Date()): LicenseInfo {
    const today = todayIst(now);
    // Valid through the end of the expiry day (India).
    const daysLeft = dayNumber(this.payload.expiresAt) - dayNumber(today);
    const status: LicenseStatus = daysLeft < 0 ? "EXPIRED" : daysLeft <= EXPIRING_DAYS ? "EXPIRING" : "ACTIVE";
    return { createdAt: this.payload.createdAt, expiresAt: this.payload.expiresAt, daysLeft, status, development: this.development };
  }

  isExpired(now?: Date): boolean {
    return this.info(now).status === "EXPIRED";
  }

}
