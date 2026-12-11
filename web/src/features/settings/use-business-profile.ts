"use client";

import { useEffect, useMemo, useState } from "react";
import { ApiError, NetworkError } from "@/lib/api/client";
import { createSettingsApi } from "@/lib/api/settings";
import { useAuth } from "@/lib/auth/use-auth";
import type { BusinessProfile } from "./business.types";

export type ProfileLoad =
  | { kind: "loading" }
  | { kind: "ready"; profile: BusinessProfile | null }
  | { kind: "error"; message: string };

/** Loads the business profile; "never saved" (404) is a normal answer with `profile: null`. */
export function useBusinessProfile(): { state: ProfileLoad; retry: () => void } {
  const { client } = useAuth();
  const api = useMemo(() => createSettingsApi(client), [client]);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<(ProfileLoad & { attempt: number }) | null>(null);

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

  return { state: !state || state.attempt !== attempt ? { kind: "loading" } : state, retry: () => setAttempt((n) => n + 1) };
}
