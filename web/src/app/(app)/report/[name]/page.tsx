import type { Metadata } from "next";
import { ReportView } from "@/features/reports/report-view";

export const metadata: Metadata = { title: "Report" };

export default async function ReportPage({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  return <ReportView name={name} />;
}
