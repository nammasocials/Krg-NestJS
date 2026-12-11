"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Search, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/shared/button";
import { Input } from "@/components/ui/shared/input";
import { PageSpinner, Spinner } from "@/components/ui/shared/spinner";
import { useToast } from "@/components/ui/shared/toast";
import { ApiError, NetworkError } from "@/lib/api/client";
import { createCustomersApi } from "@/lib/api/customers";
import { createInvoicesApi } from "@/lib/api/invoices";
import { createProductsApi } from "@/lib/api/products";
import { createSettingsApi } from "@/lib/api/settings";
import { useAuth } from "@/lib/auth/use-auth";
import type { CustomerListItem } from "../customers/customer.types";
import { checkLogoFile, LOGO_ACCEPT } from "../customers/logo-file";
import { STATE_NAMES } from "../customers/state-names";
import { formatRupees, unitName } from "../products/format";
import type { ProductListItem } from "../products/product.types";
import type { BusinessProfile } from "../settings/business.types";
import { financialYearStart, PIECES_PER_UNIT, supplyLabel, todayIst } from "./format";
import type { SupplyType } from "./invoice.types";
import { calculateTax, TaxOverflowError } from "./tax-calculator";

const MAX_LINES = 50;
const MAX_QTY = 100_000;

const messageOf = (err: unknown) =>
  err instanceof NetworkError
    ? "Could not reach the server. Check your connection and try again."
    : err instanceof ApiError
      ? err.status >= 500
        ? "The server is not responding right now. Please try again in a moment."
        : err.message
      : "Something went wrong. Please try again.";

interface Line {
  product: ProductListItem;
  /** What is typed in the box (kept as text so it can be empty while typing). */
  qty: string;
}

const parseQty = (text: string): number | null => (/^[0-9]{1,6}$/.test(text.trim()) ? Number(text.trim()) : null);
const available = (p: ProductListItem) => Math.floor(p.stock.qtyOnHand / PIECES_PER_UNIT[p.unit]);

/** A box that searches as you type and offers the matches; `onPick` gets the chosen row. */
function Picker<T extends { id: string }>({
  label,
  placeholder,
  search,
  render,
  onPick,
  disabled,
}: {
  label: string;
  placeholder: string;
  search: (q: string) => Promise<T[]>;
  render: (item: T) => React.ReactNode;
  onPick: (item: T) => void;
  disabled?: boolean;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<T[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const searchRef = useRef(search);
  useEffect(() => {
    searchRef.current = search;
  });

  useEffect(() => {
    let current = true;
    const t = setTimeout(() => {
      searchRef
        .current(q.trim())
        .then((r) => current && (setResults(r), setProblem(null)))
        .catch((err: unknown) => current && setProblem(messageOf(err)));
    }, q ? 300 : 0);
    return () => {
      current = false;
      clearTimeout(t);
    };
  }, [q]);

  return (
    <div>
      <label className="text-sm font-medium text-gray-700">
        {label}
        <div className="relative mt-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
          <Input className="h-10 pl-8" value={q} maxLength={100} placeholder={placeholder} disabled={disabled} onChange={(e) => setQ(e.target.value)} />
        </div>
      </label>
      {problem && <p role="alert" className="mt-1 text-sm text-red-600">{problem}</p>}
      {results && (
        <ul className="mt-1 max-h-56 overflow-y-auto rounded-lg border border-gray-200 bg-white text-sm">
          {results.length === 0 && <li className="p-3 text-gray-500">No matches.</li>}
          {results.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className="block w-full px-3 py-2 text-left hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none disabled:opacity-50"
                disabled={disabled}
                onClick={() => onPick(r)}
              >
                {render(r)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type Setup = { kind: "loading" } | { kind: "ready"; profile: BusinessProfile } | { kind: "missing" } | { kind: "error"; message: string };

export function CreateInvoice() {
  const router = useRouter();
  const toast = useToast();
  const { client } = useAuth();
  const customersApi = useMemo(() => createCustomersApi(client), [client]);
  const productsApi = useMemo(() => createProductsApi(client), [client]);
  const settingsApi = useMemo(() => createSettingsApi(client), [client]);
  const invoicesApi = useMemo(() => createInvoicesApi(client), [client]);

  const [setup, setSetup] = useState<Setup>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [customer, setCustomer] = useState<CustomerListItem | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const today = useMemo(() => todayIst(), []);
  const [date, setDate] = useState(today);
  const [eway, setEway] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [customerError, setCustomerError] = useState<string | null>(null);
  const [lineErrors, setLineErrors] = useState<Record<number, string>>({});

  useEffect(() => {
    let current = true;
    settingsApi
      .getBusinessProfile()
      .then((profile) => current && setSetup({ kind: "ready", profile }))
      .catch((err: unknown) => {
        if (!current) return;
        if (err instanceof ApiError && err.status === 404) return setSetup({ kind: "missing" });
        setSetup({ kind: "error", message: messageOf(err) });
      });
    return () => {
      current = false;
    };
  }, [settingsApi, attempt]);

  const supplyType: SupplyType | null =
    setup.kind === "ready" && customer ? (customer.stateCode === setup.profile.stateCode ? "INTRA" : "INTER") : null;

  const quantities = lines.map((l) => parseQty(l.qty));
  const qtyProblems = lines.map((l, i) => {
    const q = quantities[i];
    if (q === null || q < 1) return "Enter a whole number of 1 or more.";
    if (q > MAX_QTY) return `At most ${MAX_QTY.toLocaleString("en-IN")} per line.`;
    if (q > available(l.product)) return `Only ${available(l.product)} ${available(l.product) === 1 ? "unit" : "units"} in stock.`;
    return null;
  });
  const allValid = lines.length > 0 && qtyProblems.every((p) => p === null);

  const tax = useMemo(() => {
    if (!supplyType || !allValid) return null;
    try {
      return calculateTax(
        supplyType,
        lines.map((l, i) => ({ quantity: quantities[i]!, unitPrice: l.product.unitPrice, gstRate: l.product.gstRate })),
      );
    } catch (err) {
      if (err instanceof TaxOverflowError) return "overflow" as const;
      throw err;
    }
    // quantities is derived from lines
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supplyType, allValid, lines]);

  function addProduct(product: ProductListItem) {
    setLines((current) => {
      const at = current.findIndex((l) => l.product.id === product.id);
      if (at >= 0) {
        const next = [...current];
        const n = parseQty(next[at]!.qty) ?? 0;
        next[at] = { ...next[at]!, qty: String(Math.min(n + 1, MAX_QTY)) };
        return next;
      }
      if (current.length >= MAX_LINES) {
        toast.error(`An invoice can have at most ${MAX_LINES} lines.`);
        return current;
      }
      return [...current, { product, qty: "1" }];
    });
    setLineErrors({});
  }

  function showApiError(err: unknown) {
    setCustomerError(null);
    setLineErrors({});
    setFormError(null);
    if (err instanceof ApiError) {
      const errors = ((err.data as { errors?: unknown } | null)?.errors ?? []) as unknown[];
      const messages = errors.filter((e): e is string => typeof e === "string");
      if (err.code === "BUSINESS_PROFILE_MISSING") return setSetup({ kind: "missing" });
      if (err.code === "INSUFFICIENT_STOCK") {
        const found: Record<number, string> = {};
        for (const m of messages) {
          const at = lines.findIndex((l) => m.startsWith(`${l.product.name}:`));
          if (at >= 0) found[at] = m.slice(m.indexOf(":") + 1).trim().replace(/^/, "Not enough stock: ");
        }
        if (Object.keys(found).length > 0) return setLineErrors(found);
      }
      if (err.code === "VALIDATION_FAILED" && messages.length > 0) {
        const found: Record<number, string> = {};
        const rest: string[] = [];
        for (const m of messages) {
          const line = /^items\.(\d+)\.\w+\s+(.*)$/.exec(m);
          if (line) found[Number(line[1])] = line[2]!;
          else if (m.startsWith("customerId")) setCustomerError(m.replace(/^customerId\s+/, ""));
          else rest.push(m);
        }
        setLineErrors(found);
        if (rest.length > 0) setFormError(rest.join(" "));
        return;
      }
    }
    setFormError(messageOf(err));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (!customer) return setCustomerError("Choose a customer.");
    if (!allValid) return setFormError("Add at least one product and fix the quantities.");
    setFormError(null);
    setSubmitting(true);
    try {
      const invoice = await invoicesApi.create({
        customerId: customer.id,
        invoiceDate: date,
        items: lines.map((l, i) => ({ productId: l.product.id, quantity: quantities[i]! })),
      });
      if (eway) {
        try {
          await invoicesApi.uploadEwayBill(invoice.id, eway);
        } catch (err) {
          toast.error(`Invoice ${invoice.invoiceNo} was issued, but the e-way bill was not attached: ${messageOf(err)} Attach it on the invoice page.`);
          router.push(`/invoice/${invoice.id}`);
          return;
        }
      }
      toast.success(`Issued ${invoice.invoiceNo}`);
      router.push(`/invoice/${invoice.id}`);
    } catch (err) {
      showApiError(err);
      setSubmitting(false);
    }
  }

  async function onPickEway(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const problem = await checkLogoFile(file);
    if (problem) return void toast.error(problem);
    setEway(file);
  }

  if (setup.kind === "loading") return <PageSpinner label="Loading…" />;
  if (setup.kind === "error") {
    return (
      <div role="alert" className="flex min-h-[16rem] flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-gray-700">{setup.message}</p>
        <Button variant="outline" onClick={() => { setSetup({ kind: "loading" }); setAttempt((n) => n + 1); }}>Retry</Button>
      </div>
    );
  }
  if (setup.kind === "missing") {
    return (
      <section className="mx-auto max-w-xl rounded-lg bg-white p-6 text-center shadow-sm">
        <h1 className="text-xl font-bold text-gray-800">Set up your business details first</h1>
        <p className="mt-2 text-sm text-gray-600">Invoices need your GSTIN and state to work out the tax.</p>
        <Button className="mt-4 h-10 px-4" nativeButton={false} render={<Link href="/settings/business" />}>Open business details</Button>
      </section>
    );
  }

  const intra = supplyType === "INTRA";
  const totals = tax && tax !== "overflow" ? tax.totals : null;

  return (
    <section className="mx-auto max-w-5xl">
      <h1 className="text-2xl font-bold text-gray-800">New invoice</h1>
      <form noValidate onSubmit={onSubmit} className="mt-4 space-y-5" aria-busy={submitting}>
        <div className="rounded-lg bg-white p-4 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-gray-800">Customer</h2>
          {customer ? (
            <div className="mt-3 flex items-start justify-between gap-3 rounded-lg border border-gray-200 p-3">
              <div className="min-w-0 text-sm">
                <p className="font-medium break-words text-gray-800">{customer.name}</p>
                <p className="text-gray-600">GSTIN <span className="font-mono">{customer.gstin}</span> · {STATE_NAMES[customer.stateCode] ?? customer.stateCode}</p>
                {supplyType && <p className="mt-1 text-xs text-gray-500">{supplyLabel(supplyType)}</p>}
              </div>
              <Button type="button" variant="outline" className="h-9 px-3" disabled={submitting} onClick={() => setCustomer(null)}>Change</Button>
            </div>
          ) : (
            <div className="mt-3">
              <Picker<CustomerListItem>
                label="Find a customer"
                placeholder="Name, email, phone or GSTIN"
                disabled={submitting}
                search={async (q) => (await customersApi.list(`?page=1&pageSize=10&sort=name${q ? `&q=${encodeURIComponent(q)}` : ""}`)).items}
                render={(c) => (
                  <>
                    <span className="font-medium">{c.name}</span>
                    <span className="block text-xs text-gray-500">{c.gstin} · {c.address.city}</span>
                  </>
                )}
                onPick={(c) => { setCustomer(c); setCustomerError(null); }}
              />
            </div>
          )}
          {customerError && <p role="alert" className="mt-2 text-sm text-red-600">{customerError}</p>}

          <div className="mt-5 max-w-xs">
            <label htmlFor="invoice-date" className="text-sm font-medium text-gray-700">Invoice date</label>
            <Input
              id="invoice-date"
              type="date"
              className="mt-1 h-10"
              value={date}
              min={financialYearStart(today)}
              max={today}
              disabled={submitting}
              onChange={(e) => setDate(e.target.value || today)}
            />
            <p className="mt-1 text-xs text-gray-500">Today or earlier in this financial year. The number is given when you save.</p>
          </div>
        </div>

        <div className="rounded-lg bg-white p-4 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-gray-800">Products</h2>
          <div className="mt-3">
            <Picker<ProductListItem>
              label="Add a product"
              placeholder="Product name"
              disabled={submitting}
              search={async (q) => (await productsApi.list(`?page=1&pageSize=10&sort=name&active=true${q ? `&q=${encodeURIComponent(q)}` : ""}`)).items}
              render={(p) => (
                <>
                  <span className="font-medium">{p.name}</span>
                  <span className="block text-xs text-gray-500">
                    {formatRupees(p.unitPrice)} per {unitName(p.unit).toLowerCase()} · GST {p.gstRate}% · {available(p)} in stock
                  </span>
                </>
              )}
              onPick={addProduct}
            />
          </div>

          {lines.length === 0 ? (
            <p className="mt-4 text-sm text-gray-500">No products added yet.</p>
          ) : (
            <ul className="mt-4 divide-y divide-gray-100">
              {lines.map((l, i) => {
                const q = quantities[i];
                const row = tax && tax !== "overflow" ? tax.items[i] : null;
                const problem = lineErrors[i] ?? (l.qty !== "" && qtyProblems[i]) ?? null;
                return (
                  <li key={l.product.id} className="py-3">
                    <div className="flex flex-wrap items-start gap-3">
                      <div className="min-w-0 flex-1 basis-48">
                        <p className="font-medium break-words text-gray-800">{l.product.name}</p>
                        <p className="text-xs text-gray-500">
                          {formatRupees(l.product.unitPrice)} per {unitName(l.product.unit).toLowerCase()} · GST {l.product.gstRate}% · {available(l.product)} in stock
                        </p>
                      </div>
                      <div>
                        <label className="sr-only" htmlFor={`qty-${i}`}>Quantity of {l.product.name}</label>
                        <Input
                          id={`qty-${i}`}
                          inputMode="numeric"
                          className="h-10 w-24 text-right"
                          value={l.qty}
                          aria-invalid={!!problem}
                          disabled={submitting}
                          onChange={(e) => {
                            const v = e.target.value;
                            setLines((cur) => cur.map((x, j) => (j === i ? { ...x, qty: v } : x)));
                            setLineErrors({});
                          }}
                        />
                      </div>
                      <p className="w-28 pt-2 text-right text-sm font-medium tabular-nums">
                        {row ? formatRupees(row.lineTotal) : q ? formatRupees(q * l.product.unitPrice) : "—"}
                      </p>
                      <Button type="button" variant="outline" className="h-10 px-3" disabled={submitting} aria-label={`Remove ${l.product.name}`} onClick={() => { setLines((cur) => cur.filter((_, j) => j !== i)); setLineErrors({}); }}>
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                    {problem && <p role="alert" className="mt-1 text-sm text-red-600">{problem}</p>}
                  </li>
                );
              })}
            </ul>
          )}

          {tax === "overflow" && <p role="alert" className="mt-3 text-sm text-red-600">The amount is too large.</p>}
          {totals && (
            <dl className="mt-4 ml-auto max-w-xs space-y-1 text-sm">
              <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{formatRupees(totals.subtotal)}</dd></div>
              {intra ? (
                <>
                  <div className="flex justify-between"><dt>CGST</dt><dd className="tabular-nums">{formatRupees(totals.cgst)}</dd></div>
                  <div className="flex justify-between"><dt>SGST</dt><dd className="tabular-nums">{formatRupees(totals.sgst)}</dd></div>
                </>
              ) : (
                <div className="flex justify-between"><dt>IGST</dt><dd className="tabular-nums">{formatRupees(totals.igst)}</dd></div>
              )}
              <div className="flex justify-between"><dt>Round off</dt><dd className="tabular-nums">{totals.roundOff < 0 ? "-" : "+"}{formatRupees(Math.abs(totals.roundOff))}</dd></div>
              <div className="flex justify-between border-t border-gray-200 pt-2 text-base font-bold"><dt>Total</dt><dd className="tabular-nums">{formatRupees(totals.grandTotal)}</dd></div>
            </dl>
          )}
          {lines.length > 0 && !customer && <p className="mt-3 text-sm text-gray-500">Choose a customer to see the tax.</p>}
        </div>

        <div className="rounded-lg bg-white p-4 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-gray-800">E-way bill (optional)</h2>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            <label className="inline-flex h-10 cursor-pointer items-center rounded-lg border border-input px-4 font-medium hover:bg-gray-50 focus-within:ring-2 focus-within:ring-ring">
              Choose image
              <input type="file" accept={LOGO_ACCEPT} className="sr-only" disabled={submitting} onChange={onPickEway} />
            </label>
            {eway ? (
              <span className="inline-flex items-center gap-1 text-gray-700">
                {eway.name}
                <button type="button" aria-label="Remove chosen file" className="rounded p-1 hover:bg-gray-100" onClick={() => setEway(null)}><X className="size-4" /></button>
              </span>
            ) : (
              <span className="text-gray-500">JPEG, PNG or WebP, up to 5 MB.</span>
            )}
          </div>
        </div>

        {formError && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">{formError}</p>}

        <div className="flex flex-wrap justify-end gap-3">
          <Button type="button" variant="outline" className="h-10 px-4" disabled={submitting} onClick={() => router.push("/invoice/list")}>Cancel</Button>
          <Button type="submit" className="h-10 px-5" disabled={submitting}>
            {submitting ? <><Spinner size="sm" label={null} /> Saving…</> : "Issue invoice"}
          </Button>
        </div>
      </form>
    </section>
  );
}
