"use client";

import { createContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import type { ApiClient } from "@/lib/api/client";
import type { AuthState } from "./auth.types";
import { setSessionHint } from "./session-hint";
import { createSessionStore, type SessionStore } from "./session-store";

export interface AuthContextValue extends AuthState {
  /** The API client that holds the access token; feature code makes its requests through it. */
  client: ApiClient;
  /** Resolves with a message to show, or null when signed in. */
  login: (username: string, password: string) => Promise<string | null>;
  logout: () => Promise<void>;
  /** Resolves with a message to show, or null when the password was changed. */
  changePassword: (currentPassword: string, newPassword: string) => Promise<string | null>;
  /** Re-reads the signed-in user from the API. */
  refreshUser: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

const SERVER_STATE: AuthState = { status: "loading", user: null };

export function AuthProvider({ children }: { children: ReactNode }) {
  // One store per page load; the access token lives only in its memory.
  const [store] = useState<SessionStore>(() => {
    const s = createSessionStore();
    // Keep the proxy's session hint in step with the verified state (see session-hint.ts).
    s.subscribe(() => {
      const { status } = s.getState();
      if (status !== "loading") setSessionHint(status === "authenticated");
    });
    return s;
  });

  const state = useSyncExternalStore(store.subscribe, store.getState, () => SERVER_STATE);

  useEffect(() => {
    void store.bootstrap();
  }, [store]);

  const value = useMemo<AuthContextValue>(
    () => ({ ...state, client: store.client, login: store.login, logout: store.logout, changePassword: store.changePassword, refreshUser: store.refreshUser }),
    [state, store],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
