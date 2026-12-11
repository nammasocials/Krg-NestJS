"use client";

import Link from "next/link";
import { useMemo } from "react";
import { createOverviewApi } from "@/lib/api/overview";
import { useAuth } from "@/lib/auth/use-auth";
import { formatDate } from "../customers/format";
import { UNIT_LABELS } from "../products/format";
import { OverviewFrame, Panel, Tile, useOverview } from "./overview-parts";

export function ProductsOverviewPage() {
  const { client } = useAuth();
  const api = useMemo(() => createOverviewApi(client), [client]);
  const state = useOverview(() => api.products(), [api]);
  const d = state.data;
  return (
    <OverviewFrame title="Products" addHref="/product/new" addLabel="Add product" state={state}>
      {d && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Products" value={String(d.total)} hint={`${d.active} active · ${d.inactive} inactive`} />
            <Tile label="Low stock" value={String(d.lowStock)} hint={`${d.lowStockThreshold} pieces or fewer`} tone={d.lowStock > 0 ? "warn" : undefined} />
            <Tile label="Out of stock" value={String(d.outOfStock)} tone={d.outOfStock > 0 ? "warn" : undefined} />
            <Tile label="Units" value={d.byUnit.map((u) => `${u.count} ${UNIT_LABELS[u.unit as "PIECE" | "PACK"]?.short ?? u.unit}`).join(" · ") || "0"} />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Panel title="Running low" empty="Nothing is running low.">
              {d.lowStockItems.length > 0 && (
                <ul className="mt-2 divide-y text-sm">
                  {d.lowStockItems.map((p) => (
                    <li key={p.id} className="flex items-baseline justify-between gap-3 py-2">
                      <Link href={`/product/${p.id}`} className="min-w-0 font-medium break-words text-brand-primary hover:underline">{p.name}</Link>
                      <span className={`shrink-0 font-semibold tabular-nums ${p.qtyOnHand === 0 ? "text-red-700" : "text-amber-700"}`}>{p.qtyOnHand} pc</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="Recently added" empty="No products yet.">
              {d.recent.length > 0 && (
                <ul className="mt-2 divide-y text-sm">
                  {d.recent.map((p) => (
                    <li key={p.id} className="flex items-baseline justify-between gap-3 py-2">
                      <Link href={`/product/${p.id}`} className="min-w-0 font-medium break-words text-brand-primary hover:underline">{p.name}</Link>
                      <span className="shrink-0 text-gray-500">{formatDate(p.createdAt)}</span>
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
