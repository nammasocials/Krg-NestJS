"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/shared/button";
import { PageSpinner } from "@/components/ui/shared/spinner";
import { ApiError, NetworkError } from "@/lib/api/client";
import { createDashboardApi } from "@/lib/api/dashboard";
import { useAuth } from "@/lib/auth/use-auth";
import { formatRupees } from "../products/format";
import type { ActivityItem, DashboardSummary, TopCustomer } from "./dashboard.types";
import { timeAgo } from "./time-ago";

interface Data {
  summary: DashboardSummary;
  top: TopCustomer[];
  activity: ActivityItem[];
}

function Tile({ label, value, hint, href, tone }: { label: string; value: string; hint?: string; href?: string; tone?: "warn" }) {
  const body = (
    <>
      <p className="text-xs font-medium tracking-wide text-gray-500 uppercase">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${tone === "warn" ? "text-amber-700" : "text-gray-800"}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-gray-500">{hint}</p>}
    </>
  );
  const cls = "rounded-lg bg-white p-4 shadow-sm";
  return href ? (
    <Link href={href} className={`${cls} block outline-none hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-ring`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function Dashboard() {
  const { client } = useAuth();
  const api = useMemo(() => createDashboardApi(client), [client]);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    Promise.all([api.summary(), api.topCustomers(5), api.activity(10)])
      .then(([summary, top, activity]) => current && (setData({ summary, top, activity }), setError(null)))
      .catch((err: unknown) => {
        if (!current) return;
        setError(
          err instanceof NetworkError
            ? "Could not reach the server. Check your connection and try again."
            : err instanceof ApiError && err.status < 500
              ? err.message
              : "The server is not responding right now. Please try again in a moment.",
        );
      });
    return () => {
      current = false;
    };
  }, [api, attempt]);

  if (error) {
    return (
      <div role="alert" className="flex min-h-[16rem] flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-gray-700">{error}</p>
        <Button variant="outline" onClick={() => { setError(null); setAttempt((n) => n + 1); }}>Retry</Button>
      </div>
    );
  }
  if (!data) return <PageSpinner label="Loading dashboard…" />;

  const { summary: s, top, activity } = data;
  return (
    <section>
      <h1 className="text-2xl font-bold text-gray-800">Dashboard</h1>
      <p className="mt-1 text-sm text-gray-600">Invoice figures are for the financial year {s.financialYear}.</p>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Revenue" value={formatRupees(s.invoices.revenue)} hint="Issued invoices, incl. GST" href="/invoice/list" />
        <Tile label="Invoices issued" value={String(s.invoices.issued)} hint={`${s.invoices.issuedToday} today · ${s.invoices.cancelled} cancelled`} href="/invoice/list" />
        <Tile label="Customers" value={String(s.customers)} href="/customer/list" />
        <Tile label="Products" value={String(s.products.total)} hint={`${s.products.active} active`} href="/product/list" />
      </div>
      {(s.products.lowStock > 0 || s.products.outOfStock > 0) && (
        <p role="status" className="mt-3 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
          Stock needs attention: {s.products.outOfStock} product{s.products.outOfStock === 1 ? "" : "s"} out of stock, {s.products.lowStock} running low.{" "}
          <Link href="/product/list" className="font-medium underline">Open products</Link>
        </p>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg bg-white p-4 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-gray-800">Top customers</h2>
          {top.length === 0 ? (
            <p className="mt-3 text-sm text-gray-500">No invoices yet this year.</p>
          ) : (
            <ol className="mt-3 divide-y divide-gray-100">
              {top.map((c, i) => (
                <li key={c.customerId} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="mr-2 text-gray-400">{i + 1}.</span>
                    <Link href={`/customer/${c.customerId}`} className="font-medium break-words text-brand-primary hover:underline">{c.name}</Link>
                    <span className="block pl-5 text-xs text-gray-500">{c.invoices} invoice{c.invoices === 1 ? "" : "s"}</span>
                  </span>
                  <span className="font-medium tabular-nums">{formatRupees(c.total)}</span>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="rounded-lg bg-white p-4 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-gray-800">Recent activity</h2>
          {activity.length === 0 ? (
            <p className="mt-3 text-sm text-gray-500">Nothing has happened yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-gray-100">
              {activity.map((a) => (
                <li key={a.id} className="py-2 text-sm">
                  {a.redirectUrl ? (
                    <Link href={a.redirectUrl} className="break-words text-gray-800 hover:underline">{a.description}</Link>
                  ) : (
                    <span className="break-words text-gray-800">{a.description}</span>
                  )}
                  <span className="block text-xs text-gray-500">{timeAgo(a.at)}{a.actor ? ` · ${a.actor}` : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
