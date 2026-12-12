import pdfmake from "pdfmake";
import path from "node:path";
import type { BusinessLogoService } from "../../settings/business-logo.service";

const FONT_DIR = path.join(path.dirname(require.resolve("pdfmake/package.json")), "fonts", "Roboto");
const f = (name: string) => path.join(FONT_DIR, name);
pdfmake.setFonts({
  Roboto: { normal: f("Roboto-Regular.ttf"), bold: f("Roboto-Medium.ttf"), italics: f("Roboto-Italic.ttf"), bolditalics: f("Roboto-MediumItalic.ttf") },
});
// A document may only read the bundled fonts, and never fetches anything from the network.
pdfmake.setUrlAccessPolicy(() => false);
pdfmake.setLocalAccessPolicy((p: string) => path.resolve(p).startsWith(FONT_DIR));

export { pdfmake };

/** 12345678 paise -> "1,23,456.78" (Indian digit grouping). */
export function inr(paise: number): string {
  const neg = paise < 0;
  const abs = Math.abs(paise);
  const whole = String(Math.floor(abs / 100));
  const frac = String(abs % 100).padStart(2, "0");
  const last3 = whole.slice(-3);
  const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${rest ? `${rest},` : ""}${last3}.${frac}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** `invoiceDate` is UTC midnight of the India calendar date, so the UTC fields are the date. */
export function formatDate(d: Date): string {
  return `${String(d.getUTCDate()).padStart(2, "0")} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
/** A moment as India wall-clock time: "12 Dec 2026, 14:05". */
export function formatDateTimeIst(d: Date): string {
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  return `${formatDate(ist)}, ${ist.toISOString().slice(11, 16)}`;
}

/** The business logo as a data URL, or undefined (no logo, or a type the PDF library cannot draw, such as WebP). */
export async function logoDataUrl(logos: BusinessLogoService): Promise<string | undefined> {
  try {
    const file = await logos.read();
    if (file.mime !== "image/png" && file.mime !== "image/jpeg") {
      file.stream.destroy();
      return undefined;
    }
    const chunks: Buffer[] = [];
    for await (const c of file.stream) chunks.push(c as Buffer);
    return `data:${file.mime};base64,${Buffer.concat(chunks).toString("base64")}`;
  } catch {
    return undefined;
  }
}
