export interface DashboardSummary {
  financialYear: string;
  customers: number;
  products: { total: number; active: number; lowStock: number; outOfStock: number };
  invoices: { issued: number; cancelled: number; issuedToday: number; revenue: number };
}

export interface TopCustomer {
  customerId: string;
  name: string;
  invoices: number;
  total: number;
}

export interface ActivityItem {
  id: string;
  at: string;
  description: string;
  redirectUrl?: string;
  actor?: string;
}
