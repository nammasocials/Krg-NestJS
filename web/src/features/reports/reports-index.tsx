"use client";

import Link from "next/link";
import { can } from "@/lib/auth/can";
import { useAuth } from "@/lib/auth/use-auth";
import { REPORTS } from "./report-config";

/** The cards on the Reports page; the audit trail is shown only to admins. */
export function ReportsIndex() {
  const { user } = useAuth();
  const shown = REPORTS.filter((r) => !r.adminOnly || can(user?.role, "report.audit"));
  return (
    <section>
      <h1 className="text-2xl font-bold text-gray-800">Reports</h1>
      <p className="mt-1 text-sm text-gray-600">Choose a report, set its filters, then print it or save it as PDF or Excel.</p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((r) => (
          <li key={r.name}>
            <Link href={`/report/${r.name}`} className="block h-full rounded-lg bg-white p-4 shadow-sm transition-shadow hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
              <h2 className="font-semibold text-gray-800">{r.title}</h2>
              <p className="mt-1 text-sm text-gray-600">{r.description}</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
