import Link from "next/link";
import { formatRupees } from "../products/format";
import { formatInvoiceDate } from "./format";
import type { InvoiceListItem } from "./invoice.types";
import { StatusBadge } from "./invoice-list";

/** Grid layout: invoices have no picture, so the customer's initial stands in for it. */
export function InvoiceGrid({ items }: { items: InvoiceListItem[] }) {
  return (
    <ul className="grid grid-cols-1 gap-3 p-3 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {items.map((i) => (
        <li key={i.id}>
          <Link
            href={`/invoice/${i.id}`}
            aria-label={`View invoice ${i.invoiceNo}`}
            className="flex h-full items-center gap-3 rounded-lg border border-gray-200 bg-white p-3 outline-none hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span aria-hidden="true" className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-2xl font-bold text-gray-500">
              {i.customerName.trim().charAt(0).toUpperCase() || "?"}
            </span>
            <span className="min-w-0">
              <span className="block font-mono text-sm font-semibold text-brand-primary">{i.invoiceNo}</span>
              <span className="block text-sm break-words text-gray-800">{i.customerName}</span>
              <span className="block text-sm text-gray-600 tabular-nums">{formatRupees(i.grandTotal)} · {formatInvoiceDate(i.invoiceDate)}</span>
              <span className="mt-1 block"><StatusBadge status={i.status} /></span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
