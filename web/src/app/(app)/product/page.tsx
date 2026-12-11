import type { Metadata } from "next";
import { ProductsOverviewPage } from "@/features/overview/products-overview";

export const metadata: Metadata = { title: "Products overview" };

export default function ProductsOverviewRoute() {
  return <ProductsOverviewPage />;
}
