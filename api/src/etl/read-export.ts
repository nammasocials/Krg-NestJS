import { readFile } from "node:fs/promises";
import path from "node:path";
import { LEGACY_FILES, type LegacyData } from "./legacy.types";

/** `sqlcmd` and SSMS write UTF-16 or UTF-8 with a byte-order mark: both are accepted. */
export function decodeExport(buf: Buffer): string {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString("utf16le");
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString("utf8");
  return buf.toString("utf8");
}

/** A table that has no rows exports as nothing at all (SQL Server returns no JSON). */
export function parseRows<T>(text: string, file: string): T[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error(`${file} is not valid JSON (was the export wrapped over several lines? see etl/README.md)`);
  }
  if (!Array.isArray(parsed)) throw new Error(`${file} must hold a JSON array`);
  return parsed as T[];
}

export async function readExport(dir: string): Promise<LegacyData> {
  const out: Partial<LegacyData> = {};
  for (const [key, file] of Object.entries(LEGACY_FILES) as [keyof typeof LEGACY_FILES, string][]) {
    let buf: Buffer;
    try {
      buf = await readFile(path.join(dir, file));
    } catch {
      throw new Error(`Missing ${file} in ${dir}`);
    }
    (out as Record<string, unknown>)[key] = parseRows(decodeExport(buf), file);
  }
  return out as LegacyData;
}
