import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DEFAULT_NUMBER_TEMPLATE, renderNumberTemplate, validateNumberTemplate } from "./number-template";

// The same file is read by the API's tests (api/src/invoices/number-template.spec.ts).
const samples = JSON.parse(readFileSync(fileURLToPath(new URL("../../../../shared/number-template.samples.json", import.meta.url)), "utf8")) as {
  valid: string[];
  invalid: { template: string; why: string }[];
  render: { template: string; prefix: string; fy: string; date: string; seq: number; result: string }[];
};

describe("invoice number template (shared samples)", () => {
  it("the default is valid", () => expect(validateNumberTemplate(DEFAULT_NUMBER_TEMPLATE)).toBeNull());
  it.each(samples.valid)("accepts %s", (t) => expect(validateNumberTemplate(t)).toBeNull());
  it.each(samples.invalid.map((s) => [s.template, s.why] as const))("rejects %s (%s)", (t) => expect(validateNumberTemplate(t)).not.toBeNull());
  it.each(samples.render.map((s) => [s.template, s] as const))("renders %s", (_t, s) =>
    expect(renderNumberTemplate(s.template, { prefix: s.prefix, fy: s.fy, date: s.date, seq: s.seq })).toBe(s.result),
  );
});
