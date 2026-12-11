"use client";

import Link from "next/link";
import { useMemo } from "react";
import { createOverviewApi } from "@/lib/api/overview";
import { useAuth } from "@/lib/auth/use-auth";
import { formatRupees } from "../products/format";
import { formatInvoiceDate } from "../invoices/format";
import { StatusBadge } from "../invoices/invoice-list";
import type { InvoiceStatus } from "../invoices/invoice.types";
import { OverviewFrame, Panel, Tile, useOverview } from "./overview-parts";

export function InvoicesOverviewPage() {
  const { client } = useAuth();
  const api = useMemo(() => createOverviewApi(client), [client]);
  const state = useOverview(() => api.invoices(), [api]);
  const d = state.data;
  return (
    <OverviewFrame title="Invoices" addHref="/invoice/new" addLabel="New invoice" state={state}>
      {d && (
        <div className="space-y-4">
          <p className="text-sm text-gray-600">Financial year {d.financialYear}</p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Revenue" value={formatRupees(d.revenue)} hint="Issued, incl. GST" />
            <Tile label="Issued" value={String(d.issued)} hint={`${d.cancelled} cancelled`} />
            <Tile label="Average invoice" value={formatRupees(d.average)} />
            <Tile label="This month" value={formatRupees(d.thisMonth.revenue)} hint={`${d.thisMonth.count} invoices`} />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Panel title="Supply type" empty="No invoices yet.">
              {d.issued > 0 && (
                <ul className="mt-2 divide-y text-sm">
                  <li className="flex justify-between py-2"><span>Same state (CGST + SGST)</span><span className="font-semibold tabular-nums">{d.supply.intra}</span></li>
                  <li className="flex justify-between py-2"><span>Other state (IGST)</span><span className="font-semibold tabular-nums">{d.supply.inter}</span></li>
                </ul>
              )}
            </Panel>
            <Panel title="Latest invoices" empty="No invoices yet.">
              {d.recent.length > 0 && (
                <ul className="mt-2 divide-y text-sm">
                  {d.recent.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
                      <Link href={`/invoice/${i.id}`} className="font-mono font-medium text-brand-primary hover:underline">{i.invoiceNo}</Link>
                      <span className="min-w-0 flex-1 break-words text-gray-600">{i.customerName}</span>
                      <span className="tabular-nums">{formatRupees(i.grandTotal)}</span>
                      <span className="flex w-full items-center gap-2 text-xs text-gray-500 sm:w-auto">
                        {formatInvoiceDate(i.invoiceDate)} <StatusBadge status={i.status as InvoiceStatus} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      )}
    </OverviewFrame>
  );
}
