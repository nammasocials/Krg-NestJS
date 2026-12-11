"use client";

import Link from "next/link";
import { notFound, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/shared/button";
import { PageSpinner, Spinner } from "@/components/ui/shared/spinner";
import { useToast } from "@/components/ui/shared/toast";
import { ApiError, NetworkError } from "@/lib/api/client";
import { createInvoicesApi } from "@/lib/api/invoices";
import { useAuth } from "@/lib/auth/use-auth";
import type { Invoice } from "./invoice.types";
import { useInvoice } from "./use-invoice";

export const NOTES_MAX = 300;

const messageOf = (err: unknown) =>
  err instanceof NetworkError
    ? "Could not reach the server. Check your connection and try again."
    : err instanceof ApiError && err.status < 500
      ? err.message
      : "Something went wrong. Please try again.";

function EditForm({ invoice }: { invoice: Invoice }) {
  const router = useRouter();
  const toast = useToast();
  const { client } = useAuth();
  const api = useMemo(() => createInvoicesApi(client), [client]);
  const [notes, setNotes] = useState(invoice.notes ?? "");
  const [saving, setSaving] = useState(false);
  const closed = invoice.status === "CANCELLED";
  const unchanged = notes.trim() === (invoice.notes ?? "");
  const tooLong = notes.trim().length > NOTES_MAX;

  async function save() {
    if (saving || unchanged || tooLong) return;
    setSaving(true);
    try {
      await api.update(invoice.id, { notes: notes.trim() });
      toast.success("Invoice updated");
      router.push(`/invoice/${invoice.id}`);
    } catch (err) {
      toast.error(messageOf(err));
      setSaving(false);
    }
  }

  return (
    <section className="mx-auto max-w-3xl rounded-lg bg-white p-4 shadow-sm sm:p-6">
      <h1 className="text-2xl font-bold break-words text-gray-800">Edit {invoice.invoiceNo}</h1>
      <p className="mt-1 text-sm text-gray-600">
        An issued invoice is a tax document: its lines, tax and number are locked. You can change the notes here, and replace the e-way bill
        on the View tab.
      </p>
      {closed ? (
        <p role="status" className="mt-4 rounded-md bg-gray-50 p-3 text-sm text-gray-700">
          This invoice is cancelled, so it can no longer be edited.
        </p>
      ) : (
        <>
          <label htmlFor="notes" className="mt-5 block text-sm font-medium text-gray-700">Notes</label>
          <textarea
            id="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={4}
            disabled={saving}
            aria-invalid={tooLong || undefined}
            aria-describedby="notes-count"
            className="mt-1 w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <p id="notes-count" className={`mt-1 text-xs ${tooLong ? "text-red-600" : "text-gray-500"}`}>
            {notes.trim().length} / {NOTES_MAX}
          </p>
          <div className="mt-4 flex flex-wrap justify-end gap-3 border-t border-gray-100 pt-4">
            <Button variant="outline" className="h-10 px-4" nativeButton={false} render={<Link href={`/invoice/${invoice.id}`} />}>Cancel</Button>
            <Button className="h-10 px-5" disabled={saving || unchanged || tooLong} onClick={save}>
              {saving ? <><Spinner size="sm" label={null} /> Saving…</> : "Save"}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

export function EditInvoice({ id }: { id: string }) {
  const { state, retry } = useInvoice(id);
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
  return <EditForm invoice={state.invoice} />;
}
