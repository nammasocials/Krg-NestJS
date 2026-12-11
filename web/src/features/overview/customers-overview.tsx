"use client";

import Link from "next/link";
import { useMemo } from "react";
import { createOverviewApi } from "@/lib/api/overview";
import { useAuth } from "@/lib/auth/use-auth";
import { formatDate } from "../customers/format";
import { stateName } from "../customers/state-names";
import { OverviewFrame, Panel, Tile, useOverview } from "./overview-parts";

export function CustomersOverviewPage() {
  const { client } = useAuth();
  const api = useMemo(() => createOverviewApi(client), [client]);
  const state = useOverview(() => api.customers(), [api]);
  const d = state.data;
  return (
    <OverviewFrame title="Customers" addHref="/customer/new" addLabel="Add customer" state={state}>
      {d && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Tile label="Customers" value={String(d.total)} />
            <Tile label="Added this month" value={String(d.addedThisMonth)} />
            <Tile label="With a logo" value={String(d.withLogo)} hint={`${d.total - d.withLogo} without`} />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Panel title="Top states" empty="No customers yet.">
              {d.topStates.length > 0 && (
                <ul className="mt-2 divide-y text-sm">
                  {d.topStates.map((s) => (
                    <li key={s.stateCode} className="flex justify-between py-2">
                      <span>{stateName(s.stateCode)}</span>
                      <span className="font-semibold tabular-nums">{s.count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="Recently added" empty="No customers yet.">
              {d.recent.length > 0 && (
                <ul className="mt-2 divide-y text-sm">
                  {d.recent.map((c) => (
                    <li key={c.id} className="flex items-baseline justify-between gap-3 py-2">
                      <Link href={`/customer/${c.id}`} className="min-w-0 font-medium break-words text-brand-primary hover:underline">{c.name}</Link>
                      <span className="shrink-0 text-gray-500">{c.city} · {formatDate(c.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      )}
    </OverviewFrame>
  );
}
