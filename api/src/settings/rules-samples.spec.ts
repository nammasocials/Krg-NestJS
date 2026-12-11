import { readFileSync } from "node:fs";
import path from "node:path";
import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { SaveBusinessProfileDto } from "./dto/save-business-profile.dto";

const samples = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../../shared/business-rules.samples.json"), "utf8"),
) as {
  invoicePrefix: { value: string; valid: boolean }[];
  address: { value: string; valid: boolean }[];
};

const base = { name: "Krg Traders", gstin: "29AAPFU0939F1ZR", address: "12 Market Road", invoicePrefix: "KRG" };
const problems = (patch: object, field: string) =>
  validateSync(plainToInstance(SaveBusinessProfileDto, { ...base, ...patch })).filter((e) => e.property === field);

describe("shared business rule samples (API side)", () => {
  it.each(samples.invoicePrefix.map((s) => [JSON.stringify(s.value), s.value, s.valid] as const))("prefix %s", (_l, value, valid) => {
    expect(problems({ invoicePrefix: value }, "invoicePrefix").length === 0).toBe(valid);
  });
  it.each(samples.address.map((s) => [JSON.stringify(s.value), s.value, s.valid] as const))("address %s", (_l, value, valid) => {
    expect(problems({ address: value }, "address").length === 0).toBe(valid);
  });
});
