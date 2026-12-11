import type { ActivityItem, DashboardSummary, TopCustomer } from "@/features/dashboard/dashboard.types";
import type { ApiClient } from "./client";

export function createDashboardApi(client: Pick<ApiClient, "request">) {
  return {
    summary: () => client.request<DashboardSummary>("/dashboard/summary"),
    topCustomers: (limit = 5) => client.request<TopCustomer[]>(`/dashboard/top-customers?limit=${limit}`),
    activity: (limit = 10) => client.request<ActivityItem[]>(`/dashboard/activity?limit=${limit}`),
  };
}
