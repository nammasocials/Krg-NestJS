"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/shared/button";
import { Input } from "@/components/ui/shared/input";
import { Label } from "@/components/ui/shared/label";
import { Spinner } from "@/components/ui/shared/spinner";
import { useToast } from "@/components/ui/shared/toast";
import { ApiError, NetworkError } from "@/lib/api/client";
import { createSettingsApi } from "@/lib/api/settings";
import { can } from "@/lib/auth/can";
import { useAuth } from "@/lib/auth/use-auth";
import { useBranding } from "@/features/branding/branding-provider";
import { cn } from "@/lib/utils";
import { Field } from "../customers/customer-form";
import type { LogoChange } from "../customers/logo-file";
import { LogoPicker } from "../customers/logo-picker";
import { STATE_NAMES } from "../customers/state-names";
import { useUnsavedGuard } from "../customers/use-unsaved-guard";
import type { BusinessProfile } from "./business.types";
import {
  businessSchema,
  EMPTY_VALUES,
  isUnchanged,
  toFormValues,
  toInput,
  type BusinessField,
  type BusinessFormValues,
} from "./business-schema";

const FIELD_ORDER: BusinessField[] = ["name", "gstin", "address", "invoicePrefix", "invoiceFooter", "setName", "setSize"];
const LABELS: Record<BusinessField, string> = {
  name: "Business name",
  gstin: "GSTIN",
  address: "Address",
  invoicePrefix: "Invoice prefix",
  invoiceFooter: "Invoice footer",
  setName: "Set name",
  setSize: "Items per set",
};

const messageOf = (err: unknown) =>
  err instanceof NetworkError
    ? "Could not reach the server. Check your connection and try again."
    : err instanceof ApiError
      ? err.status >= 500
        ? "The server is not responding right now. Please try again in a moment."
        : err.message
      : "Something went wrong. Please try again.";

/** API validation messages start with the field name ("gstin must be …"). */
function fieldErrors(err: unknown): Partial<Record<BusinessField, string>> {
  const out: Partial<Record<BusinessField, string>> = {};
  if (!(err instanceof ApiError) || err.code !== "VALIDATION_FAILED") return out;
  const list = (err.data as { errors?: unknown } | null)?.errors;
  if (!Array.isArray(list)) return out;
  for (const m of list) {
    if (typeof m !== "string") continue;
    const field = FIELD_ORDER.find((f) => m.startsWith(f));
    if (field && !out[field]) out[field] = `${LABELS[field]} ${m.slice(field.length).trim()}.`.replace(/\.\.$/, ".");
  }
  return out;
}

export function BusinessForm({ initial }: { initial: BusinessProfile | null }) {
  const toast = useToast();
  const { client, user } = useAuth();
  const { refresh: refreshBranding, title } = useBranding();
  const readOnly = !can(user?.role, "settings.edit");
  const api = useMemo(() => createSettingsApi(client), [client]);

  const [saved, setSaved] = useState<BusinessProfile | null>(initial);
  const [submitting, setSubmitting] = useState(false);
  const [change, setChange] = useState<LogoChange>({ action: "keep" });
  const [savedLogo, setSavedLogo] = useState<Blob | null>(null);
  const [logoLoading, setLogoLoading] = useState(!!initial?.logo);
  const hasLogo = !!saved?.logo;

  useEffect(() => {
    if (!initial?.logo) return;
    let current = true;
    api
      .getLogoBlob()
      .then((blob) => current && setSavedLogo(blob))
      .catch(() => current && toast.error("The saved logo could not be loaded."))
      .finally(() => current && setLogoLoading(false));
    return () => {
      current = false;
    };
    // The logo is fetched once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  const {
    register,
    control,
    handleSubmit,
    setError,
    setFocus,
    reset,
    formState: { errors, isDirty },
  } = useForm<BusinessFormValues>({
    resolver: zodResolver(businessSchema),
    defaultValues: initial ? toFormValues(initial) : EMPTY_VALUES,
    mode: "onTouched",
  });

  useUnsavedGuard(isDirty || change.action !== "keep");
  const gstinValue = useWatch({ control, name: "gstin" });
  const stateCode = /^[0-9]{2}/.exec(gstinValue.trim())?.[0];
  const stateText = stateCode ? STATE_NAMES[stateCode] : undefined;

  async function onSubmit(values: BusinessFormValues) {
    if (submitting) return;
    setSubmitting(true);
    let current: BusinessProfile;
    try {
      current = saved && isUnchanged(saved, values) ? saved : await api.saveBusinessProfile(toInput(values));
    } catch (err) {
      const mapped = fieldErrors(err);
      const names = FIELD_ORDER.filter((f) => mapped[f]);
      for (const f of names) setError(f, { type: "server", message: mapped[f] });
      if (names[0]) setTimeout(() => setFocus(names[0]!), 0);
      else toast.error(messageOf(err));
      setSubmitting(false);
      return;
    }

    if (change.action !== "keep") {
      try {
        if (change.action === "replace") await api.uploadLogo(change.file);
        else if (hasLogo) await api.removeLogo();
        current = await api.getBusinessProfile();
        setSavedLogo(change.action === "replace" ? change.file : null);
        setChange({ action: "keep" });
      } catch (err) {
        if (!(change.action === "remove" && err instanceof ApiError && err.status === 404)) {
          setSaved(current);
          reset(toFormValues(current));
          setSubmitting(false);
          toast.error(`The details were saved, but the logo was not: ${messageOf(err)} Press Save to try again.`);
          return;
        }
      }
    }

    const nothing = saved !== null && isUnchanged(saved, values) && change.action === "keep";
    setSaved(current);
    reset(toFormValues(current));
    setSubmitting(false);
    if (nothing) toast.info("No changes to save.");
    else {
      toast.success("Business details saved.");
      void refreshBranding(); // the header, login page and tab title show the new name and logo
    }
  }

  return (
    <section className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-bold text-gray-800">Site &amp; business details</h1>
      {readOnly && (
        <p role="status" className="mt-2 rounded-md bg-gray-50 p-3 text-sm text-gray-700">
          You can view this page, but only an admin can change it.
        </p>
      )}
      {!saved && (
        <p role="status" className="mt-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
          Set up your business details before issuing invoices.
        </p>
      )}
      <p className="mt-1 text-sm text-gray-600">
        Fields marked <span className="text-red-600">*</span> are required. The business name and logo are also the name and logo of this site
        (now: <span className="font-medium">{title}</span>).
      </p>

      <form
        noValidate
        onSubmit={handleSubmit(onSubmit)}
        className="mt-4 grid gap-5 rounded-lg bg-white p-4 shadow-sm sm:p-6 md:grid-cols-2"
        aria-busy={submitting}
      >
        <fieldset disabled={readOnly} className="contents">
        <Field id="name" label="Business name (tenant name)" required error={errors.name?.message} className="md:col-span-2">
          {(p) => <Input {...p} className="h-10" autoComplete="organization" disabled={submitting} {...register("name")} />}
        </Field>

        <Field id="gstin" label="GSTIN" required error={errors.gstin?.message}>
          {(p) => (
            <Controller
              control={control}
              name="gstin"
              render={({ field }) => (
                <Input
                  {...p}
                  name={field.name}
                  ref={field.ref}
                  value={field.value}
                  onBlur={field.onBlur}
                  onChange={(e) => field.onChange(e.target.value.toUpperCase())}
                  maxLength={15}
                  className={cn("h-10", "font-mono uppercase")}
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={submitting}
                />
              )}
            />
          )}
        </Field>

        <div>
          <Label htmlFor="state">State</Label>
          <div className="mt-1.5">
            <Input
              id="state"
              readOnly
              tabIndex={-1}
              value={stateText ? `${stateText} (${stateCode})` : ""}
              placeholder="Taken from the first two digits of the GSTIN"
              className="h-10 bg-gray-50 text-gray-700"
              aria-describedby="state-hint"
            />
          </div>
          <p id="state-hint" className="mt-1 text-xs text-gray-500">
            Decides CGST + SGST (same state) or IGST (other state).
          </p>
        </div>

        <Field id="address" label="Address" required error={errors.address?.message} className="md:col-span-2">
          {(p) => <Input {...p} className="h-10" autoComplete="street-address" disabled={submitting} {...register("address")} />}
        </Field>

        <Field
          id="invoicePrefix"
          label="Invoice prefix"
          required
          error={errors.invoicePrefix?.message}
          hint="2 to 10 letters or digits, e.g. KRG. Applies to invoices created afterwards."
        >
          {(p) => (
            <Controller
              control={control}
              name="invoicePrefix"
              render={({ field }) => (
                <Input
                  {...p}
                  name={field.name}
                  ref={field.ref}
                  value={field.value}
                  onBlur={field.onBlur}
                  onChange={(e) => field.onChange(e.target.value.toUpperCase())}
                  maxLength={10}
                  className="h-10 font-mono uppercase"
                  autoComplete="off"
                  disabled={submitting}
                />
              )}
            />
          )}
        </Field>

        <Field id="invoiceFooter" label="Invoice footer" error={errors.invoiceFooter?.message} className="md:col-span-2">
          {(p) => <Input {...p} className="h-10" disabled={submitting} {...register("invoiceFooter")} />}
        </Field>

        <Field
          id="setName"
          label="Set name"
          required
          error={errors.setName?.message}
          hint='What a group of items is called on the products page, e.g. "Pack", "Box", "Dozen".'
        >
          {(p) => <Input {...p} maxLength={20} className="h-10" autoComplete="off" disabled={submitting} {...register("setName")} />}
        </Field>

        <Field
          id="setSize"
          label="Items per set"
          required
          error={errors.setSize?.message}
          hint="How many pieces one set holds (2 to 1000). Stock stays counted in pieces, so changing this reprices products sold by the set."
        >
          {(p) => <Input {...p} inputMode="numeric" maxLength={4} className="h-10" autoComplete="off" disabled={submitting} {...register("setSize")} />}
        </Field>

        <div className="md:col-span-2">
          <LogoPicker
            saved={savedLogo}
            loadingSaved={logoLoading}
            change={change}
            onChange={setChange}
            disabled={submitting || !saved}
          />
          {!saved && <p className="mt-1 text-xs text-gray-500">Save the details first, then add a logo.</p>}
        </div>

        {!readOnly && (
        <div className="flex flex-wrap justify-end gap-3 border-t border-gray-100 pt-4 md:col-span-2">
          <Button type="submit" className="h-10 px-5" disabled={submitting}>
            {submitting ? (
              <>
                <Spinner size="sm" label={null} /> Saving…
              </>
            ) : (
              "Save"
            )}
          </Button>
        </div>
        )}
        </fieldset>
      </form>
    </section>
  );
}
