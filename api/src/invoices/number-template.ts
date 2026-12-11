/**
 * Invoice number template. Tokens: {PREFIX} the business prefix, {FY} 2026-27, {FYS} 26-27, {YYYY} {YY} {MM} (invoice date),
 * {SEQ} or {SEQ:n} the running number (n = digits, 1-9; {SEQ} means 5). Between tokens only A-Z, 0-9, "/" and "-".
 * The running number restarts every financial year, so a financial-year token is required: otherwise
 * April would repeat last year's numbers. Web copy: web/src/features/settings/number-template.ts (same samples file).
 */
export const DEFAULT_NUMBER_TEMPLATE = "{PREFIX}/{FY}/{SEQ:5}";
export const MAX_TEMPLATE_LENGTH = 40;
/** GST rule: an invoice number has at most 16 characters. Longer templates are allowed but flagged. */
export const GST_NUMBER_LIMIT = 16;

const TOKEN = /\{([A-Z]+)(?::(\d+))?\}/g;
const SIMPLE = new Set(["PREFIX", "FY", "FYS", "YYYY", "YY", "MM"]);

export const normalizeTemplate = (t: string) => t.trim().toUpperCase();

/** Returns a message for the first problem, or null when the template is usable. */
export function validateNumberTemplate(template: string): string | null {
  const t = normalizeTemplate(template);
  if (t.length === 0 || t.length > MAX_TEMPLATE_LENGTH) return `must be 1 to ${MAX_TEMPLATE_LENGTH} characters`;

  let seq = 0;
  let fy = 0;
  for (const m of t.matchAll(TOKEN)) {
    const [, name, digits] = m;
    if (name === "SEQ") {
      seq++;
      if (digits !== undefined && !(Number(digits) >= 1 && Number(digits) <= 9)) return "{SEQ:n} needs n from 1 to 9";
    } else if (!SIMPLE.has(name!) || digits !== undefined) {
      return `unknown token ${m[0]}`;
    }
    if (name === "FY" || name === "FYS") fy++;
  }
  if (seq !== 1) return "must contain {SEQ} exactly once";
  if (fy === 0) return "must contain {FY} or {FYS} (the number restarts every financial year)";
  if (/[^A-Z0-9/\-]/.test(t.replace(TOKEN, ""))) return "may contain only letters, digits, / and - besides the {tokens}";
  return null;
}

export interface NumberParts {
  prefix: string;
  /** "2026-27" */
  fy: string;
  /** Invoice date, YYYY-MM-DD */
  date: string;
  seq: number;
}

export function renderNumberTemplate(template: string, p: NumberParts): string {
  return normalizeTemplate(template).replace(TOKEN, (_m, name: string, digits?: string) => {
    switch (name) {
      case "PREFIX": return p.prefix;
      case "FY": return p.fy;
      case "FYS": return `${p.fy.slice(2, 4)}-${p.fy.slice(5)}`;
      case "YYYY": return p.date.slice(0, 4);
      case "YY": return p.date.slice(2, 4);
      case "MM": return p.date.slice(5, 7);
      default: return String(p.seq).padStart(digits ? Number(digits) : 5, "0");
    }
  });
}
