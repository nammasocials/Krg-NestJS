import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { businessSchema, EMPTY_VALUES, isUnchanged, toFormValues, toInput } from "./business-schema";

// The same file is read by the API's tests (api/src/settings/rules-samples.spec.ts).
const samples = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../../../shared/business-rules.samples.json", import.meta.url)), "utf8"),
) as {
  invoicePrefix: { value: string; valid: boolean }[];
  address: { value: string; valid: boolean }[];
};

const good = { ...EMPTY_VALUES, name: "Krg Traders", gstin: "29AAPFU0939F1ZR", address: "12 Market Road" };
const ok = (patch: object) => businessSchema.safeParse({ ...good, ...patch }).success;

describe("business schema", () => {
  it("accepts a valid profile", () => expect(ok({})).toBe(true));
  it.each(samples.invoicePrefix.map((s) => [JSON.stringify(s.value), s.value, s.valid] as const))("prefix %s", (_l, v, valid) =>
    expect(ok({ invoicePrefix: v })).toBe(valid),
  );
  it.each(samples.address.map((s) => [JSON.stringify(s.value), s.value, s.valid] as const))("address %s", (_l, v, valid) =>
    expect(ok({ address: v })).toBe(valid),
  );
  it("rejects a bad GSTIN, a short name and a long footer", () => {
    expect(ok({ gstin: "29AAPFU0939F1ZX" })).toBe(false);
    expect(ok({ name: "K" })).toBe(false);
    expect(ok({ invoiceFooter: "x".repeat(301) })).toBe(false);
  });
  it("toInput trims, upper-cases and omits an empty footer", () => {
    expect(toInput({ ...good, gstin: " 29aapfu0939f1zr ", invoicePrefix: "krg" })).toEqual({
      name: "Krg Traders",
      gstin: "29AAPFU0939F1ZR",
      address: "12 Market Road",
      invoicePrefix: "KRG",
      setName: "Pack",
      setSize: 10,
    });
  });
  it("checks the set name and items per set", () => {
    expect(ok({ setName: "Box", setSize: "12" })).toBe(true);
    expect(ok({ setName: "" })).toBe(false);
    expect(ok({ setName: "x".repeat(21) })).toBe(false);
    expect(ok({ setName: "Box!" })).toBe(false);
    for (const v of ["", "1", "1001", "2.5", "abc"]) expect(ok({ setSize: v })).toBe(false);
  });
  it("isUnchanged compares with what is saved", () => {
    const saved = { name: "Krg Traders", gstin: "29AAPFU0939F1ZR", stateCode: "29", address: "12 Market Road", invoicePrefix: "KRG", invoiceNumberTemplate: "{PREFIX}/{FY}/{SEQ:5}" };
    expect(isUnchanged(saved, toFormValues(saved))).toBe(true);
    expect(isUnchanged(saved, { ...toFormValues(saved), invoicePrefix: "ABC" })).toBe(false);
  });
});
