import type { Metadata } from "next";
import { AccountPage } from "@/features/settings/account-page";

export const metadata: Metadata = { title: "My account" };

export default function AccountSettingsPage() {
  return <AccountPage />;
}
