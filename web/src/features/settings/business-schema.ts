import { z } from "zod";
import { DEFAULT_PACK, PACK_NAME_MAX, PACK_SIZE_MAX, PACK_SIZE_MIN } from "@/lib/pack-config";
import { gstinProblem, normalizeGstin } from "../customers/gstin";
import { NAME_PATTERN } from "../customers/customer-schema";
import type { BusinessProfile, BusinessProfileInput } from "./business.types";

/** Same rules as the API (api/src/settings/dto/save-business-profile.dto.ts). */
export const PREFIX_PATTERN = /^[A-Z0-9]{2,10}$/;

export const businessSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Business name is required.")
    .min(2, "Business name must be at least 2 characters.")
    .max(100, "Business name can be at most 100 characters.")
    .regex(NAME_PATTERN, "Business name may contain letters, digits and . , & ' ( ) / + - only."),
  gstin: z
    .string()
    .trim()
    .min(1, "GSTIN is required.")
    .superRefine((value, ctx) => {
      const problem = gstinProblem(value);
      if (problem) ctx.addIssue({ code: "custom", message: problem });
    }),
  address: z
    .string()
    .trim()
    .min(1, "Address is required.")
    .min(5, "Address must be at least 5 characters.")
    .max(300, "Address can be at most 300 characters."),
  invoicePrefix: z
    .string()
    .trim()
    .min(1, "Invoice prefix is required.")
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(PREFIX_PATTERN, "Invoice prefix must be 2 to 10 letters or digits.")),
  invoiceFooter: z.string().trim().max(300, "Footer can be at most 300 characters."),
  setName: z
    .string()
    .trim()
    .min(1, "Set name is required.")
    .max(PACK_NAME_MAX, `Set name can be at most ${PACK_NAME_MAX} characters.`)
    .regex(/^[A-Za-z0-9][A-Za-z0-9 ]*$/, "Set name may contain letters, digits and spaces only."),
  setSize: z
    .string()
    .trim()
    .min(1, "Items per set is required.")
    .regex(/^\d{1,4}$/, "Items per set must be a whole number.")
    .refine((v) => Number(v) >= PACK_SIZE_MIN && Number(v) <= PACK_SIZE_MAX, `Items per set must be between ${PACK_SIZE_MIN} and ${PACK_SIZE_MAX}.`),
});

export type BusinessFormValues = z.input<typeof businessSchema>;
export type BusinessField = keyof BusinessFormValues;

export const EMPTY_VALUES: BusinessFormValues = { name: "", gstin: "", address: "", invoicePrefix: "KRG", invoiceFooter: "", setName: DEFAULT_PACK.name, setSize: String(DEFAULT_PACK.size) };

export const toFormValues = (p: BusinessProfile): BusinessFormValues => ({
  name: p.name,
  gstin: p.gstin,
  address: p.address,
  invoicePrefix: p.invoicePrefix,
  invoiceFooter: p.invoiceFooter ?? "",
  setName: p.setName ?? DEFAULT_PACK.name,
  setSize: String(p.setSize ?? DEFAULT_PACK.size),
});

export function toInput(values: BusinessFormValues): BusinessProfileInput {
  const footer = (values.invoiceFooter ?? "").trim();
  return {
    name: values.name.trim(),
    gstin: normalizeGstin(values.gstin),
    address: values.address.trim(),
    invoicePrefix: values.invoicePrefix.trim().toUpperCase(),
    setName: values.setName.trim(),
    setSize: Number(values.setSize),
    ...(footer ? { invoiceFooter: footer } : {}),
  };
}

/** True when the form values equal what is saved (nothing to send). */
export function isUnchanged(saved: BusinessProfile, values: BusinessFormValues): boolean {
  const a = toInput(toFormValues(saved));
  const b = toInput(values);
  return JSON.stringify(a) === JSON.stringify(b);
}
