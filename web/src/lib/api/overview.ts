import type { ApiClient } from "./client";

export interface CustomersOverview {
  total: number;
  addedThisMonth: number;
  withLogo: number;
  topStates: { stateCode: string; count: number }[];
  recent: { id: string; name: string; city: string; createdAt: string }[];
}

export interface ProductsOverview {
  total: number;
  active: number;
  inactive: number;
  outOfStock: number;
  lowStock: number;
  lowStockThreshold: number;
  byUnit: { unit: string; count: number }[];
  lowStockItems: { id: string; name: string; unit: string; qtyOnHand: number }[];
  recent: { id: string; name: string; createdAt: string }[];
}

export interface InvoicesOverview {
  financialYear: string;
  issued: number;
  cancelled: number;
  revenue: number;
  average: number;
  thisMonth: { count: number; revenue: number };
  supply: { intra: number; inter: number };
  recent: { id: string; invoiceNo: string; customerName: string; grandTotal: number; status: string; invoiceDate: string }[];
}

export function createOverviewApi(client: Pick<ApiClient, "request">) {
  return {
    customers: () => client.request<CustomersOverview>("/dashboard/overview/customers"),
    products: () => client.request<ProductsOverview>("/dashboard/overview/products"),
    invoices: () => client.request<InvoicesOverview>("/dashboard/overview/invoices"),
  };
}
