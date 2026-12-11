import type { Metadata } from "next";
import { CustomersOverviewPage } from "@/features/overview/customers-overview";

export const metadata: Metadata = { title: "Customers overview" };

export default function CustomersOverviewRoute() {
  return <CustomersOverviewPage />;
}
