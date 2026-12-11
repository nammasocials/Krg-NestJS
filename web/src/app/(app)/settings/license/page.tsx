import type { Metadata } from "next";
import { LicensePage } from "@/features/settings/license-page";

export const metadata: Metadata = { title: "License" };

export default function LicenseSettingsPage() {
  return <LicensePage />;
}
