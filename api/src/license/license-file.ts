import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { isRealDate } from "../invoices/fy";

/** What the license file holds. Dates are calendar dates (YYYY-MM-DD, India). */
export interface LicensePayload {
  createdAt: string;
  expiresAt: string;
}

export type LicenseErrorCode = "BAD_FORMAT" | "WRONG_PASSPHRASE" | "INVALID_CONTENT";

export class LicenseError extends Error {
  constructor(
    readonly code: LicenseErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const MAGIC = "KRG-LICENSE-1";
const SALT = 16;
const IV = 12;
const TAG = 16;
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 } as const;

const keyFor = (passphrase: string, salt: Buffer) => scryptSync(passphrase, salt, 32, SCRYPT);

export function validatePayload(p: unknown): LicensePayload {
  const o = p as Partial<LicensePayload> | null;
  if (
    !o ||
    typeof o.createdAt !== "string" ||
    typeof o.expiresAt !== "string" ||
    !isRealDate(o.createdAt) ||
    !isRealDate(o.expiresAt)
  ) {
    throw new LicenseError("INVALID_CONTENT", "The license content is not valid (a created date and an expiry date are required).");
  }
  if (o.expiresAt < o.createdAt) throw new LicenseError("INVALID_CONTENT", "The license expires before it was created.");
  // Files made by an earlier version also carried a super admin password; it is ignored and dropped.
  return { createdAt: o.createdAt, expiresAt: o.expiresAt };
}

/** Encrypts the payload (AES-256-GCM, key from the passphrase with scrypt) into a text file body. */
export function encryptLicense(payload: LicensePayload, passphrase: string): string {
  const clean = validatePayload(payload);
  if (passphrase.length < 8) throw new LicenseError("INVALID_CONTENT", "The license passphrase must be at least 8 characters.");
  const salt = randomBytes(SALT);
  const iv = randomBytes(IV);
  const cipher = createCipheriv("aes-256-gcm", keyFor(passphrase, salt), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(clean), "utf8"), cipher.final()]);
  const blob = Buffer.concat([salt, iv, cipher.getAuthTag(), body]).toString("base64");
  return `${MAGIC}\n${blob.match(/.{1,64}/g)?.join("\n") ?? ""}\n`;
}

/** Throws `LicenseError` for a file that is not ours, a wrong passphrase, or tampered content. */
export function decryptLicense(text: string, passphrase: string): LicensePayload {
  const lines = text.replace(/\r/g, "").trim().split("\n");
  if (lines[0] !== MAGIC) throw new LicenseError("BAD_FORMAT", "This is not a license file.");
  const raw = Buffer.from(lines.slice(1).join(""), "base64");
  if (raw.length < SALT + IV + TAG + 2) throw new LicenseError("BAD_FORMAT", "The license file is damaged.");

  const salt = raw.subarray(0, SALT);
  const iv = raw.subarray(SALT, SALT + IV);
  const tag = raw.subarray(SALT + IV, SALT + IV + TAG);
  const body = raw.subarray(SALT + IV + TAG);
  let json: string;
  try {
    const decipher = createDecipheriv("aes-256-gcm", keyFor(passphrase, salt), iv);
    decipher.setAuthTag(tag);
    json = Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
  } catch {
    // GCM cannot tell a wrong passphrase from edited content: both fail the authentication tag.
    throw new LicenseError("WRONG_PASSPHRASE", "The license passphrase is wrong, or the file was changed.");
  }
  return validatePayload(JSON.parse(json));
}
