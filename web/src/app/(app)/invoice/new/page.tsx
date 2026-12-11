import type { Metadata } from "next";
import { CreateInvoice } from "@/features/invoices/create-invoice";

export const metadata: Metadata = { title: "New invoice" };

export default function NewInvoicePage() {
  return <CreateInvoice />;
}
