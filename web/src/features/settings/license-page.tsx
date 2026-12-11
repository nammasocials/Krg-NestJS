"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/shared/button";
import { PageSpinner } from "@/components/ui/shared/spinner";
import { createUsersApi, type LicenseInfo } from "@/lib/api/users";
import { useAuth } from "@/lib/auth/use-auth";
import { formatInvoiceDate } from "../invoices/format";
import { cn } from "@/lib/utils";

const STATUS: Record<LicenseInfo["status"], { label: string; className: string }> = {
  ACTIVE: { label: "Active", className: "bg-green-50 text-green-800" },
  EXPIRING: { label: "Expiring soon", className: "bg-amber-50 text-amber-900" },
  EXPIRED: { label: "Expired", className: "bg-red-50 text-red-800" },
};

const when = (daysLeft: number) =>
  daysLeft < 0 ? `expired ${-daysLeft} day${daysLeft === -1 ? "" : "s"} ago` : daysLeft === 0 ? "expires today" : `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`;

/** Read-only for everyone: the license is a file on the server, changed by whoever issued it. */
export function LicensePage() {
  const { client } = useAuth();
  const api = useMemo(() => createUsersApi(client), [client]);
  const [state, setState] = useState<{ license: LicenseInfo } | { error: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    api
      .license()
      .then((license) => current && setState({ license }))
      .catch(() => current && setState({ error: "Could not load the license details." }));
    return () => {
      current = false;
    };
  }, [api, attempt]);

  if (!state) return <PageSpinner label="Loading license…" />;
  if ("error" in state) {
    return (
      <div role="alert" className="flex min-h-[16rem] flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-gray-700">{state.error}</p>
        <Button variant="outline" onClick={() => { setState(null); setAttempt((n) => n + 1); }}>Retry</Button>
      </div>
    );
  }
  const { license } = state;
  const s = STATUS[license.status];

  return (
    <div className="mx-auto max-w-3xl rounded-lg bg-white p-4 shadow-sm sm:p-6">
      <h1 className="text-2xl font-bold text-gray-800">License</h1>
      <dl className="mt-4 grid gap-4 sm:grid-cols-3">
        <div>
          <dt className="text-sm text-gray-500">Created</dt>
          <dd className="mt-1 font-semibold text-gray-800">{formatInvoiceDate(`${license.createdAt}T00:00:00.000Z`)}</dd>
        </div>
        <div>
          <dt className="text-sm text-gray-500">Expires</dt>
          <dd className="mt-1 font-semibold text-gray-800">{formatInvoiceDate(`${license.expiresAt}T00:00:00.000Z`)}</dd>
          <dd className="text-sm text-gray-600">{license.development ? "development stand-in" : when(license.daysLeft)}</dd>
        </div>
        <div>
          <dt className="text-sm text-gray-500">Status</dt>
          <dd className="mt-1"><span className={cn("rounded-full px-2.5 py-1 text-sm font-semibold", s.className)}>{s.label}</span></dd>
        </div>
      </dl>
      {license.status === "EXPIRED" && (
        <p role="alert" className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-800">
          The system is read-only: you can view and export, but nothing can be added or changed until the license is renewed.
        </p>
      )}
      <p className="mt-5 text-sm text-gray-600">
        The license is a file on the server. To renew it or change the super admin password, ask whoever issued your license.
      </p>
    </div>
  );
}
