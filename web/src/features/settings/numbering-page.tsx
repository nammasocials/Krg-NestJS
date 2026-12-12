"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/shared/button";
import { Input } from "@/components/ui/shared/input";
import { Label } from "@/components/ui/shared/label";
import { PageSpinner, Spinner } from "@/components/ui/shared/spinner";
import { useToast } from "@/components/ui/shared/toast";
import { ApiError } from "@/lib/api/client";
import { createSettingsApi } from "@/lib/api/settings";
import { can } from "@/lib/auth/can";
import { useAuth } from "@/lib/auth/use-auth";
import { financialYearStart, todayIst } from "../invoices/format";
import type { BusinessProfile } from "./business.types";
import {
  DEFAULT_NUMBER_TEMPLATE,
  GST_NUMBER_LIMIT,
  normalizeTemplate,
  renderNumberTemplate,
  validateNumberTemplate,
} from "./number-template";
import { useBusinessProfile } from "./use-business-profile";

const TOKENS: [string, string][] = [
  ["{PREFIX}", "the invoice prefix from Site & business"],
  ["{FY}", "financial year, 2026-27"],
  ["{FYS}", "short financial year, 26-27"],
  ["{YYYY} {YY} {MM}", "year / month of the invoice date"],
  ["{SEQ} or {SEQ:n}", "running number, n digits (default 5); restarts every financial year"],
];

const financialYearOf = (date: string) => {
  const start = Number(financialYearStart(date).slice(0, 4));
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
};

function NumberingForm({ profile, onSaved }: { profile: BusinessProfile; onSaved: (p: BusinessProfile) => void }) {
  const toast = useToast();
  const { client, user } = useAuth();
  const api = useMemo(() => createSettingsApi(client), [client]);
  const editable = can(user?.role, "settings.edit");
  const [template, setTemplate] = useState(profile.invoiceNumberTemplate ?? DEFAULT_NUMBER_TEMPLATE);
  const [saving, setSaving] = useState(false);

  const problem = validateNumberTemplate(template);
  const today = todayIst();
  const preview = problem
    ? null
    : renderNumberTemplate(template, { prefix: profile.invoicePrefix, fy: financialYearOf(today), date: today, seq: 1 });
  const unchanged = normalizeTemplate(template) === profile.invoiceNumberTemplate;

  async function save() {
    if (problem || saving || unchanged) return;
    setSaving(true);
    try {
      const saved = await api.saveBusinessProfile({
        name: profile.name,
        gstin: profile.gstin,
        address: profile.address,
        invoicePrefix: profile.invoicePrefix,
        setName: profile.setName,
        setSize: profile.setSize,
        invoiceNumberTemplate: normalizeTemplate(template),
        ...(profile.invoiceFooter ? { invoiceFooter: profile.invoiceFooter } : {}),
      });
      onSaved(saved);
      setTemplate(saved.invoiceNumberTemplate);
      toast.success("Invoice numbering saved. It applies to the next invoice.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl rounded-lg bg-white p-4 shadow-sm sm:p-6">
      <h1 className="text-2xl font-bold text-gray-800">Invoice numbering</h1>
      <p className="mt-1 text-sm text-gray-600">
        How invoice numbers look. The running number carries on from the last invoice of the financial year, so changing the pattern never
        repeats or skips a number.
      </p>

      {!editable && (
        <p role="status" className="mt-3 rounded-md bg-gray-50 p-3 text-sm text-gray-700">
          You can view this page, but only an admin can change it.
        </p>
      )}

      <div className="mt-5 space-y-1.5">
        <Label htmlFor="template">Number template</Label>
        <Input
          id="template"
          value={template}
          onChange={(e) => setTemplate(e.target.value.toUpperCase())}
          disabled={!editable || saving}
          maxLength={40}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={problem ? true : undefined}
          aria-describedby="template-help"
          className="h-10 font-mono"
        />
        <div id="template-help" aria-live="polite" className="min-h-10 text-sm">
          {problem ? (
            <p className="text-validation">{problem}</p>
          ) : (
            <>
              <p className="text-gray-700">
                Next invoice would be <span className="font-mono font-semibold">{preview}</span>
                <span className="text-gray-500"> (prefix {profile.invoicePrefix}; change it under Site &amp; business)</span>
              </p>
              {preview && preview.length > GST_NUMBER_LIMIT && (
                <p className="mt-1 rounded bg-amber-50 p-2 text-amber-900">
                  That is {preview.length} characters. GST allows at most {GST_NUMBER_LIMIT} in an invoice number; use {"{FYS}"} instead of {"{FY}"}
                  or a shorter prefix.
                </p>
              )}
            </>
          )}
        </div>
      </div>

      <details className="mt-3 text-sm text-gray-700">
        <summary className="cursor-pointer font-medium">Available parts</summary>
        <ul className="mt-2 space-y-1">
          {TOKENS.map(([t, d]) => (
            <li key={t}>
              <code className="rounded bg-gray-100 px-1">{t}</code> — {d}
            </li>
          ))}
        </ul>
        <p className="mt-2">Besides these, only letters, digits, / and - are allowed. Include {"{SEQ}"} once and {"{FY}"} or {"{FYS}"}.</p>
      </details>

      {editable && (
        <div className="mt-5 flex flex-wrap justify-end gap-3 border-t border-gray-100 pt-4">
          <Button variant="outline" className="h-10 px-4" disabled={saving || template === DEFAULT_NUMBER_TEMPLATE} onClick={() => setTemplate(DEFAULT_NUMBER_TEMPLATE)}>
            Use default
          </Button>
          <Button className="h-10 px-5" disabled={!!problem || saving || unchanged} onClick={save}>
            {saving ? (
              <>
                <Spinner size="sm" label={null} /> Saving…
              </>
            ) : (
              "Save"
            )}
          </Button>
        </div>
      )}
    </div>
  );
}

export function NumberingPage() {
  const { state, retry } = useBusinessProfile();
  const [saved, setSaved] = useState<BusinessProfile | null>(null);

  if (state.kind === "loading") return <PageSpinner label="Loading invoice numbering…" />;
  if (state.kind === "error") {
    return (
      <div role="alert" className="flex min-h-[16rem] flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-gray-700">{state.message}</p>
        <Button variant="outline" onClick={retry}>Retry</Button>
      </div>
    );
  }
  const profile = saved ?? state.profile;
  if (!profile) {
    return (
      <p role="status" className="mx-auto max-w-3xl rounded-md bg-amber-50 p-4 text-sm text-amber-900">
        Save your business details first, then come back here.{" "}
        <Link href="/settings/business" className="font-semibold underline">Open Site &amp; business</Link>
      </p>
    );
  }
  return <NumberingForm profile={profile} onSaved={setSaved} />;
}
