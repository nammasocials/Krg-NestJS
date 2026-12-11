"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, NetworkError } from "@/lib/api/client";
import { createInvoicesApi } from "@/lib/api/invoices";
import { useAuth } from "@/lib/auth/use-auth";
import type { Invoice } from "./invoice.types";

export type InvoiceLoad =
  | { kind: "loading" }
  | { kind: "ready"; invoice: Invoice }
  | { kind: "missing" }
  | { kind: "error"; message: string };

type Answer = { id: string; attempt: number } & Exclude<InvoiceLoad, { kind: "loading" }>;

export function useInvoice(id: string): { state: InvoiceLoad; retry: () => void; setInvoice: (invoice: Invoice) => void } {
  const { client } = useAuth();
  const api = useMemo(() => createInvoicesApi(client), [client]);
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<Answer | null>(null);

  useEffect(() => {
    let current = true;
    api
      .get(id)
      .then((invoice) => current && setAnswer({ id, attempt, kind: "ready", invoice }))
      .catch((err: unknown) => {
        if (!current) return;
        if (err instanceof ApiError && err.status === 404) return setAnswer({ id, attempt, kind: "missing" });
        const message =
          err instanceof NetworkError
            ? "Could not reach the server. Check your connection and try again."
            : err instanceof ApiError && err.status < 500
              ? err.message
              : "The server is not responding right now. Please try again in a moment.";
        setAnswer({ id, attempt, kind: "error", message });
      });
    return () => {
      current = false;
    };
  }, [api, id, attempt]);

  const setInvoice = useCallback((invoice: Invoice) => setAnswer({ id, attempt, kind: "ready", invoice }), [id, attempt]);
  const state: InvoiceLoad = answer && answer.id === id && answer.attempt === attempt ? answer : { kind: "loading" };
  return { state, retry: () => setAttempt((n) => n + 1), setInvoice };
}
