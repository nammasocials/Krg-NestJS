import type { Metadata } from "next";
import { BusinessPage } from "@/features/settings/business-page";

export const metadata: Metadata = { title: "Business details" };

export default function BusinessSettingsPage() {
  return <BusinessPage />;
}
