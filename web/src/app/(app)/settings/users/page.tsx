import type { Metadata } from "next";
import { UsersPage } from "@/features/settings/users-page";

export const metadata: Metadata = { title: "Users" };

export default function UsersSettingsPage() {
  return <UsersPage />;
}
