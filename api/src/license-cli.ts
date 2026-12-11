// `pnpm license:create | license:show | license:renew` (see docs/07-deployment.md).
// Secrets come from environment variables or a prompt, never from the command line.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { todayIst } from "./invoices/fy";
import { decryptLicense, encryptLicense } from "./license/license-file";

const args = process.argv.slice(2);
const command = args[0];
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

async function ask(envName: string, question: string): Promise<string> {
  const fromEnv = process.env[envName];
  if (fromEnv) return fromEnv;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(`${question}: `)).trim();
  } finally {
    rl.close();
  }
}

async function main() {
  const file = resolve(flag("file") ?? process.env.LICENSE_FILE ?? "license.lic");
  const passphrase = await ask("LICENSE_PASSPHRASE", "License passphrase");

  if (command === "create") {
    if (existsSync(file) && !args.includes("--force")) throw new Error(`${file} already exists (use --force to replace it).`);
    const expiresAt = flag("expires") ?? (await ask("LICENSE_EXPIRES", "Expiry date (YYYY-MM-DD)"));
    writeFileSync(file, encryptLicense({ createdAt: todayIst(), expiresAt }, passphrase));
    console.log(`License written to ${file} (valid until ${expiresAt}).`);
  } else if (command === "show") {
    const p = decryptLicense(readFileSync(file, "utf8"), passphrase);
    const left = Math.round((Date.parse(`${p.expiresAt}T00:00:00Z`) - Date.parse(`${todayIst()}T00:00:00Z`)) / 86_400_000);
    const expired = left < 0;
    console.log(`Created:  ${p.createdAt}\nExpires:  ${p.expiresAt}\nStatus:   ${expired ? "EXPIRED (read-only until renewed)" : `${left} day(s) left`}`);
    // Exit code 3 = opened fine but expired (start-local.bat offers a renewal); 1 = could not open.
    if (expired) process.exitCode = 3;
  } else if (command === "renew") {
    const p = decryptLicense(readFileSync(file, "utf8"), passphrase);
    const expiresAt = flag("expires") ?? (await ask("LICENSE_EXPIRES", "New expiry date (YYYY-MM-DD)"));
    if (expiresAt <= todayIst()) throw new Error("The new expiry date must be after today.");
    writeFileSync(file, encryptLicense({ ...p, expiresAt }, passphrase));
    console.log(`Expiry changed to ${expiresAt} (created date unchanged). Restart the API to apply it.`);
  } else {
    throw new Error("Usage: license-cli <create|show|renew> [--file path] [--expires YYYY-MM-DD] [--force]");
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
