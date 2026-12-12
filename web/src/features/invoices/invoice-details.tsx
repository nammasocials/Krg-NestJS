"use client";

import Link from "next/link";
import { notFound } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { ArrowLeft, Download, FileText, Paperclip } from "lucide-react";
import { Button } from "@/components/ui/shared/button";
import { useConfirm } from "@/components/ui/shared/confirm-dialog";
import { Input } from "@/components/ui/shared/input";
import { PageSpinner, Spinner } from "@/components/ui/shared/spinner";
import { useToast } from "@/components/ui/shared/toast";
import { ApiError, NetworkError } from "@/lib/api/client";
import { createInvoicesApi } from "@/lib/api/invoices";
import { can } from "@/lib/auth/can";
import { useAuth } from "@/lib/auth/use-auth";
import { formatDate, formatRupees, unitShort } from "../products/format";
import { checkLogoFile, LOGO_ACCEPT } from "../customers/logo-file";
import { STATE_NAMES } from "../customers/state-names";
import { formatInvoiceDate, supplyLabel } from "./format";
import type { Invoice } from "./invoice.types";
import { StatusBadge } from "./invoice-list";
import { useInvoice } from "./use-invoice";

const messageOf = (err: unknown) =>
  err instanceof NetworkError
    ? "Could not reach the server. Check your connection and try again."
    : err instanceof ApiError && err.status < 500
      ? err.message
      : "Something went wrong. Please try again.";

function Money({ paise }: { paise: number }) {
  return <span className="tabular-nums">{formatRupees(paise)}</span>;
}

function Details({ invoice, onChange }: { invoice: Invoice; onChange: (i: Invoice) => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { client } = useAuth();
  const api = useMemo(() => createInvoicesApi(client), [client]);
  const fileInput = useRef<HTMLInputElement>(null);

  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { user } = useAuth();
  const mayCancel = can(user?.role, "invoice.cancel");
  const mayRemoveEway = can(user?.role, "invoice.ewayBillRemove");
  const cancelled = invoice.status === "CANCELLED";
  const intra = invoice.supplyType === "INTRA";
  const t = invoice.totals;

  async function onCancel() {
    const text = reason.trim();
    if (text.length < 3) return setReasonError("Give a reason of at least 3 characters.");
    if (text.length > 300) return setReasonError("The reason can be at most 300 characters.");
    setReasonError(null);
    const ok = await confirm({
      title: "Cancel invoice?",
      message: `${invoice.invoiceNo} will be marked cancelled and its stock returned. This cannot be undone.`,
      confirmLabel: "Cancel invoice",
      cancelLabel: "Keep invoice",
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      onChange(await api.cancel(invoice.id, text));
      setCancelling(false);
      toast.success(`Cancelled ${invoice.invoiceNo}; stock returned`);
    } catch (err) {
      if (err instanceof ApiError && err.code === "INVOICE_ALREADY_CANCELLED") {
        toast.info("This invoice was already cancelled.");
        onChange(await api.get(invoice.id).catch(() => invoice));
      } else toast.error(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const problem = await checkLogoFile(file);
    if (problem) return void toast.error(problem);
    setBusy(true);
    try {
      onChange(await api.uploadEwayBill(invoice.id, file));
      toast.success("E-way bill attached");
    } catch (err) {
      toast.error(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function onDownloadPdf() {
    setBusy(true);
    try {
      const blob = await api.getPdfBlob(invoice.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${invoice.invoiceNo.replace(/[^A-Za-z0-9._-]+/g, "-")}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      toast.error(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function onView() {
    setBusy(true);
    try {
      const blob = await api.getEwayBillBlob(invoice.id);
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      toast.error(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function onRemoveFile() {
    const ok = await confirm({ title: "Remove e-way bill?", message: "The attached image will be detached from this invoice.", confirmLabel: "Remove", destructive: true });
    if (!ok) return;
    setBusy(true);
    try {
      await api.removeEwayBill(invoice.id);
      onChange(await api.get(invoice.id));
      toast.success("E-way bill removed");
    } catch (err) {
      toast.error(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-5xl">
      <Link href="/invoice/list" className="inline-flex items-center gap-1 rounded text-sm font-medium text-brand-primary hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" /> Back to invoices
      </Link>

      <div className="mt-3 rounded-lg bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold break-all text-gray-800">{invoice.invoiceNo}</h1>
            <p className="mt-1 text-sm text-gray-600">
              {formatInvoiceDate(invoice.invoiceDate)} · {supplyLabel(invoice.supplyType)}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Button variant="outline" className="h-9 px-3" disabled={busy} onClick={onDownloadPdf}>
              {busy ? <Spinner /> : <FileText aria-hidden="true" />} Download PDF
            </Button>
            <StatusBadge status={invoice.status} />
          </div>
        </div>

        {cancelled && (
          <p role="status" className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-900">
            Cancelled{invoice.cancelledAt ? ` on ${formatDate(invoice.cancelledAt)}` : ""}. Reason: {invoice.cancelReason}. The stock was returned.
          </p>
        )}

        <div className="mt-5 grid gap-5 border-t border-gray-100 pt-5 sm:grid-cols-2">
          <div>
            <h2 className="text-xs font-medium tracking-wide text-gray-500 uppercase">Billed to</h2>
            <p className="mt-1 font-medium break-words text-gray-800">{invoice.customer.name}</p>
            <p className="text-sm break-words text-gray-600">
              {invoice.customer.address.line}, {invoice.customer.address.city} {invoice.customer.address.pincode}
            </p>
            <p className="text-sm text-gray-600">
              GSTIN <span className="font-mono">{invoice.customer.gstin}</span> · {STATE_NAMES[invoice.customer.stateCode] ?? invoice.customer.stateCode}
            </p>
          </div>
          <div>
            <h2 className="text-xs font-medium tracking-wide text-gray-500 uppercase">E-way bill</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {invoice.ewayBill ? (
                <>
                  <Button variant="outline" className="h-9 px-3" disabled={busy} onClick={onView}>
                    <Download aria-hidden="true" /> View / download
                  </Button>
                  {!cancelled && (
                    <>
                      <Button variant="outline" className="h-9 px-3" disabled={busy} onClick={() => fileInput.current?.click()}>Replace</Button>
                      {mayRemoveEway && <Button variant="outline" className="h-9 px-3" disabled={busy} onClick={onRemoveFile}>Remove</Button>}
                    </>
                  )}
                </>
              ) : cancelled ? (
                <span className="text-sm text-gray-500">None</span>
              ) : (
                <Button variant="outline" className="h-9 px-3" disabled={busy} onClick={() => fileInput.current?.click()}>
                  <Paperclip aria-hidden="true" /> Attach image
                </Button>
              )}
              <input ref={fileInput} type="file" accept={LOGO_ACCEPT} className="sr-only" tabIndex={-1} aria-label="E-way bill image" onChange={onPickFile} />
            </div>
          </div>
        </div>

        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="border-b border-gray-200 text-xs tracking-wide text-gray-500 uppercase">
              <tr>
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3">Product</th>
                <th className="py-2 pr-3">HSN</th>
                <th className="py-2 pr-3 text-right">Qty</th>
                <th className="py-2 pr-3 text-right">Price</th>
                <th className="py-2 pr-3 text-right">Taxable</th>
                <th className="py-2 pr-3 text-right">GST</th>
                <th className="py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((i) => (
                <tr key={i.lineNo} className="border-b border-gray-100 align-top">
                  <td className="py-2 pr-3">{i.lineNo}</td>
                  <td className="py-2 pr-3 break-words">{i.name}</td>
                  <td className="py-2 pr-3 font-mono">{i.hsnCode}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{i.quantity} {unitShort(i.unit)}</td>
                  <td className="py-2 pr-3 text-right"><Money paise={i.unitPrice} /></td>
                  <td className="py-2 pr-3 text-right"><Money paise={i.taxableAmount} /></td>
                  <td className="py-2 pr-3 text-right">
                    <Money paise={i.cgstAmount + i.sgstAmount + i.igstAmount} />
                    <span className="block text-xs text-gray-500">{i.gstRate}%</span>
                  </td>
                  <td className="py-2 text-right"><Money paise={i.lineTotal} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl className="mt-4 ml-auto max-w-xs space-y-1 text-sm">
          <div className="flex justify-between"><dt>Subtotal</dt><dd><Money paise={t.subtotal} /></dd></div>
          {intra ? (
            <>
              <div className="flex justify-between"><dt>CGST</dt><dd><Money paise={t.cgst} /></dd></div>
              <div className="flex justify-between"><dt>SGST</dt><dd><Money paise={t.sgst} /></dd></div>
            </>
          ) : (
            <div className="flex justify-between"><dt>IGST</dt><dd><Money paise={t.igst} /></dd></div>
          )}
          <div className="flex justify-between"><dt>Round off</dt><dd className="tabular-nums">{t.roundOff < 0 ? "-" : "+"}{formatRupees(Math.abs(t.roundOff))}</dd></div>
          <div className="flex justify-between border-t border-gray-200 pt-2 text-base font-bold"><dt>Total</dt><dd><Money paise={t.grandTotal} /></dd></div>
        </dl>

        {invoice.notes && (
          <div className="mt-4">
            <h2 className="text-xs font-medium tracking-wide text-gray-500 uppercase">Notes</h2>
            <p className="mt-1 text-sm break-words whitespace-pre-line text-gray-800">{invoice.notes}</p>
          </div>
        )}

        {!cancelled && mayCancel && (
          <div className="mt-6 border-t border-gray-100 pt-5">
            {!cancelling ? (
              <Button variant="destructive" className="h-10 px-4" onClick={() => setCancelling(true)}>Cancel invoice</Button>
            ) : (
              <div className="max-w-md">
                <label htmlFor="cancel-reason" className="text-sm font-medium text-gray-700">Reason for cancelling</label>
                <Input
                  id="cancel-reason"
                  className="mt-1 h-10"
                  value={reason}
                  maxLength={300}
                  disabled={busy}
                  aria-invalid={!!reasonError}
                  onChange={(e) => setReason(e.target.value)}
                />
                {reasonError && <p role="alert" className="mt-1 text-sm text-red-600">{reasonError}</p>}
                <div className="mt-3 flex gap-2">
                  <Button variant="outline" className="h-10 px-4" disabled={busy} onClick={() => { setCancelling(false); setReasonError(null); }}>Keep invoice</Button>
                  <Button variant="destructive" className="h-10 px-4" disabled={busy} onClick={onCancel}>
                    {busy ? <><Spinner size="sm" label={null} /> Cancelling…</> : "Cancel this invoice"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export function InvoiceDetails({ id }: { id: string }) {
  const { state, retry, setInvoice } = useInvoice(id);
  if (state.kind === "loading") return <PageSpinner label="Loading invoice…" />;
  if (state.kind === "missing") notFound();
  if (state.kind === "error") {
    return (
      <div role="alert" className="flex min-h-[16rem] flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-gray-700">{state.message}</p>
        <Button variant="outline" onClick={retry}>Retry</Button>
      </div>
    );
  }
  return <Details invoice={state.invoice} onChange={setInvoice} />;
}

