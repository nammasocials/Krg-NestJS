import type { Metadata } from "next";
import { InvoicesOverviewPage } from "@/features/overview/invoices-overview";

export const metadata: Metadata = { title: "Invoices overview" };

export default function InvoicesOverviewRoute() {
  return <InvoicesOverviewPage />;
}
