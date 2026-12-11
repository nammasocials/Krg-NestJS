"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/shared/button";
import { Input } from "@/components/ui/shared/input";
import { Spinner } from "@/components/ui/shared/spinner";
import { ApiError, NetworkError } from "@/lib/api/client";
import { createInvoicesApi } from "@/lib/api/invoices";
import { useAuth } from "@/lib/auth/use-auth";
import { formatRupees } from "../products/format";
import { formatInvoiceDate, statusLabel } from "./format";
import type { InvoicePage, InvoiceStatus } from "./invoice.types";
import { InvoiceGrid } from "./invoice-grid";
import { ViewToggle } from "@/components/ui/shared/view-toggle";
import { useViewMode } from "@/lib/view-mode";

const PAGE_SIZES = [10, 25, 50] as const;

const messageOf = (err: unknown) =>
  err instanceof NetworkError
    ? "Could not reach the server. Check your connection and try again."
    : err instanceof ApiError && err.status < 500
      ? err.message
      : "The server is not responding right now. Please try again in a moment.";

export function StatusBadge({ status }: { status: InvoiceStatus }) {
  return (
    <span
      className={
        status === "ISSUED"
          ? "inline-flex rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800"
          : "inline-flex rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800"
      }
    >
      {statusLabel(status)}
    </span>
  );
}

export function InvoiceList() {
  const { client } = useAuth();
  const api = useMemo(() => createInvoicesApi(client), [client]);

  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [status, setStatus] = useState<"" | InvoiceStatus>("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState<InvoicePage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(q.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const search = useMemo(() => {
    const p = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (debouncedQ) p.set("q", debouncedQ);
    if (status) p.set("status", status);
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    return `?${p.toString()}`;
  }, [page, pageSize, debouncedQ, status, from, to]);

  useEffect(() => {
    let current = true;
    api
      .list(search)
      .then((result) => {
        if (!current) return;
        setData(result);
        setError(null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!current) return;
        setError(messageOf(err));
        setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [api, search, reload]);

  const filter = <T,>(set: (v: T) => void) => (v: T) => {
    setLoading(true);
    set(v);
    setPage(1);
  };
  const last = Math.max(data?.totalPages ?? 1, 1);
  const [view, setView] = useViewMode();

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-800">Invoices</h1>
        <div className="flex items-center gap-2">
          <ViewToggle value={view} onChange={setView} />
          <Button nativeButton={false} render={<Link href="/invoice/new" />} className="h-10 px-4">
            <Plus aria-hidden="true" /> New invoice
          </Button>
        </div>
      </div>

      <div className="mt-4 grid gap-3 rounded-lg bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm text-gray-700 lg:col-span-1">
          Search
          <Input
            className="mt-1 h-10"
            value={q}
            maxLength={100}
            placeholder="Invoice number or customer"
            aria-label="Search invoices"
            onChange={(e) => {
              setLoading(true);
              setQ(e.target.value);
            }}
          />
        </label>
        <label className="text-sm text-gray-700">
          Status
          <select
            className="mt-1 h-10 w-full rounded-lg border border-input bg-white px-2 text-sm"
            value={status}
            onChange={(e) => filter(setStatus)(e.target.value as "" | InvoiceStatus)}
          >
            <option value="">All</option>
            <option value="ISSUED">Issued</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </label>
        <label className="text-sm text-gray-700">
          From
          <Input type="date" className="mt-1 h-10" value={from} max={to || undefined} onChange={(e) => filter(setFrom)(e.target.value)} />
        </label>
        <label className="text-sm text-gray-700">
          To
          <Input type="date" className="mt-1 h-10" value={to} min={from || undefined} onChange={(e) => filter(setTo)(e.target.value)} />
        </label>
      </div>

      <div className="mt-4 rounded-lg bg-white shadow-sm" aria-busy={loading}>
        {error ? (
          <div role="alert" className="flex flex-col items-center gap-3 p-8 text-center">
            <p className="text-gray-700">{error}</p>
            <Button variant="outline" onClick={() => { setLoading(true); setReload((n) => n + 1); }}>
              Retry
            </Button>
          </div>
        ) : !data ? (
          <div className="flex justify-center p-8"><Spinner label="Loading invoices…" /></div>
        ) : data.items.length === 0 ? (
          <p className="p-8 text-center text-gray-600">
            {debouncedQ || status || from || to ? "No invoices match these filters." : "No invoices yet. Create the first one."}
          </p>
        ) : (
          <>
            {view === "grid" ? (
              <InvoiceGrid items={data.items} />
            ) : (
              <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-gray-200 text-xs tracking-wide text-gray-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">Invoice</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3 text-right">Items</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((i) => (
                    <tr key={i.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                      <td className="px-4 py-3 font-medium">
                        <Link href={`/invoice/${i.id}`} className="text-brand-primary hover:underline">{i.invoiceNo}</Link>
                      </td>
                      <td className="px-4 py-3">{formatInvoiceDate(i.invoiceDate)}</td>
                      <td className="px-4 py-3 break-words">{i.customerName}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{i.itemCount}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatRupees(i.grandTotal)}</td>
                      <td className="px-4 py-3"><StatusBadge status={i.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-gray-100 md:hidden">
              {data.items.map((i) => (
                <li key={i.id} className="p-4 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <Link href={`/invoice/${i.id}`} className="font-medium text-brand-primary hover:underline">{i.invoiceNo}</Link>
                    <StatusBadge status={i.status} />
                  </div>
                  <p className="mt-1 break-words text-gray-800">{i.customerName}</p>
                  <p className="mt-0.5 text-gray-500">{formatInvoiceDate(i.invoiceDate)} · {i.itemCount} item(s)</p>
                  <p className="mt-1 font-medium tabular-nums">{formatRupees(i.grandTotal)}</p>
                </li>
              ))}
            </ul>
              </>
            )}
            <div className="flex flex-col gap-3 border-t border-gray-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-gray-600" aria-live="polite">
                Page {data.page} of {last} · {data.total} invoice{data.total === 1 ? "" : "s"}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm text-gray-600">
                  Per page
                  <select
                    className="h-8 rounded-lg border border-input bg-white px-2 text-sm"
                    value={pageSize}
                    onChange={(e) => { setLoading(true); setPageSize(Number(e.target.value)); setPage(1); }}
                  >
                    {PAGE_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
                <Button variant="outline" disabled={page <= 1 || loading} onClick={() => { setLoading(true); setPage(page - 1); }}>Previous</Button>
                <Button variant="outline" disabled={page >= last || loading} onClick={() => { setLoading(true); setPage(page + 1); }}>Next</Button>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
