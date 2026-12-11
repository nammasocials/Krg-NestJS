import type { Metadata } from "next";
import { NumberingPage } from "@/features/settings/numbering-page";

export const metadata: Metadata = { title: "Invoice numbering" };

export default function NumberingSettingsPage() {
  return <NumberingPage />;
}
