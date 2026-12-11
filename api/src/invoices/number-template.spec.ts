import { readFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_NUMBER_TEMPLATE, renderNumberTemplate, validateNumberTemplate } from "./number-template";

const samples = JSON.parse(readFileSync(path.resolve(__dirname, "../../../shared/number-template.samples.json"), "utf8")) as {
  valid: string[];
  invalid: { template: string; why: string }[];
  render: { template: string; prefix: string; fy: string; date: string; seq: number; result: string }[];
};

describe("invoice number template (shared samples)", () => {
  it("the default is valid and gives the numbers used so far", () => {
    expect(validateNumberTemplate(DEFAULT_NUMBER_TEMPLATE)).toBeNull();
    expect(renderNumberTemplate(DEFAULT_NUMBER_TEMPLATE, { prefix: "KRG", fy: "2026-27", date: "2026-12-11", seq: 1 })).toBe("KRG/2026-27/00001");
  });
  it.each(samples.valid)("accepts %s", (t) => expect(validateNumberTemplate(t)).toBeNull());
  it.each(samples.invalid.map((s) => [s.template, s.why] as const))("rejects %s (%s)", (t) => expect(validateNumberTemplate(t)).not.toBeNull());
  it.each(samples.render.map((s) => [s.template, s] as const))("renders %s", (_t, s) =>
    expect(renderNumberTemplate(s.template, { prefix: s.prefix, fy: s.fy, date: s.date, seq: s.seq })).toBe(s.result),
  );
});
