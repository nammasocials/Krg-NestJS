import type { Invoice, InvoiceInput, InvoicePage } from "@/features/invoices/invoice.types";
import type { ApiClient } from "./client";

const BASE = "/invoices";

export function createInvoicesApi(client: Pick<ApiClient, "request" | "requestBlob">) {
  return {
    list: (search: string, init?: { signal?: AbortSignal }) => client.request<InvoicePage>(`${BASE}${search}`, init),
    get: (id: string) => client.request<Invoice>(`${BASE}/${id}`),
    create: (input: InvoiceInput) => client.request<Invoice>(BASE, { method: "POST", body: input }),
    /** Notes only: the lines, tax and number of an issued invoice never change. An empty text clears the notes. */
    update: (id: string, changes: { notes: string }) => client.request<Invoice>(`${BASE}/${id}`, { method: "PATCH", body: changes }),
    cancel: (id: string, reason: string) => client.request<Invoice>(`${BASE}/${id}/cancel`, { method: "POST", body: { reason } }),
    uploadEwayBill: (id: string, file: Blob) => {
      const form = new FormData();
      form.append("file", file);
      return client.request<Invoice>(`${BASE}/${id}/eway-bill`, { method: "PUT", body: form });
    },
    getPdfBlob: (id: string) => client.requestBlob(`${BASE}/${id}/pdf`),
    getEwayBillBlob: (id: string) => client.requestBlob(`${BASE}/${id}/eway-bill`),
    removeEwayBill: (id: string) => client.request<void>(`${BASE}/${id}/eway-bill`, { method: "DELETE" }),
  };
}

export type InvoicesApi = ReturnType<typeof createInvoicesApi>;
