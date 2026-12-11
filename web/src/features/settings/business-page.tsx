"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/shared/button";
import { PageSpinner } from "@/components/ui/shared/spinner";
import { ApiError, NetworkError } from "@/lib/api/client";
import { createSettingsApi } from "@/lib/api/settings";
import { useAuth } from "@/lib/auth/use-auth";
import type { BusinessProfile } from "./business.types";
import { BusinessForm } from "./business-form";

type Load =
  | { kind: "loading" }
  | { kind: "ready"; profile: BusinessProfile | null }
  | { kind: "error"; message: string };

/** A missing profile is not an error here: it shows the empty form. */
export function BusinessPage() {
  const { client } = useAuth();
  const api = useMemo(() => createSettingsApi(client), [client]);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Load & { attempt: number }>({ kind: "loading", attempt: 0 });

  useEffect(() => {
    let current = true;
    api
      .getBusinessProfile()
      .then((profile) => current && setState({ kind: "ready", profile, attempt }))
      .catch((err: unknown) => {
        if (!current) return;
        if (err instanceof ApiError && err.status === 404) return setState({ kind: "ready", profile: null, attempt });
        const message =
          err instanceof NetworkError
            ? "Could not reach the server. Check your connection and try again."
            : "The server is not responding right now. Please try again in a moment.";
        setState({ kind: "error", message, attempt });
      });
    return () => {
      current = false;
    };
  }, [api, attempt]);

  if (state.attempt !== attempt || state.kind === "loading") return <PageSpinner label="Loading business details…" />;
  if (state.kind === "error") {
    return (
      <div role="alert" className="flex min-h-[16rem] flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-gray-700">{state.message}</p>
        <Button variant="outline" onClick={() => setAttempt((n) => n + 1)}>
          Retry
        </Button>
      </div>
    );
  }
  return <BusinessForm initial={state.profile} />;
}
