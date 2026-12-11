"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/shared/button";
import { PageSpinner } from "@/components/ui/shared/spinner";
import { ApiError, NetworkError } from "@/lib/api/client";

export function Tile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "warn" }) {
  return (
    <div className="rounded-lg bg-white p-4 shadow-sm">
      <p className="text-xs font-medium tracking-wide text-gray-500 uppercase">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${tone === "warn" ? "text-amber-700" : "text-gray-800"}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

export function Panel({ title, children, empty }: { title: string; children?: ReactNode; empty?: string }) {
  return (
    <section className="rounded-lg bg-white p-4 shadow-sm">
      <h2 className="text-base font-semibold text-gray-800">{title}</h2>
      {children ?? <p className="mt-2 text-sm text-gray-500">{empty}</p>}
    </section>
  );
}

/** Loads one overview, with a spinner, an error and a Retry. */
export function useOverview<T>(load: () => Promise<T>, deps: unknown[]): { data: T | null; error: string | null; retry: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    load()
      .then((d) => current && (setData(d), setError(null)))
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
    // `load` is rebuilt every render; the caller lists what it really depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt]);
  return { data, error, retry: () => { setError(null); setAttempt((n) => n + 1); } };
}

export function OverviewFrame({
  title,
  addHref,
  addLabel,
  state,
  children,
}: {
  title: string;
  addHref: string;
  addLabel: string;
  state: { data: unknown; error: string | null; retry: () => void };
  children: ReactNode;
}) {
  let body: ReactNode = children;
  if (state.error) {
    body = (
      <div role="alert" className="flex min-h-[16rem] flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-gray-700">{state.error}</p>
        <Button variant="outline" onClick={state.retry}>Retry</Button>
      </div>
    );
  } else if (!state.data) body = <PageSpinner label={`Loading ${title.toLowerCase()} overview…`} />;
  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-800">{title}</h1>
        <Button nativeButton={false} render={<Link href={addHref} />} className="h-10 px-4">
          <Plus aria-hidden="true" /> {addLabel}
        </Button>
      </div>
      <div className="mt-4">{body}</div>
    </section>
  );
}
