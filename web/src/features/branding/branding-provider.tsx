"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { setPack } from "@/lib/pack-config";
import { fetchBranding, logoSrcOf, NO_BRANDING, titleOf, type Branding } from "@/lib/branding";

interface BrandingContextValue extends Branding {
  /** "{app name} - {tenant name}" */
  title: string;
  logoSrc: string;
  /** Re-reads the public branding (after the business details or logo were saved). */
  refresh: () => Promise<void>;
}

const BrandingContext = createContext<BrandingContextValue | null>(null);

/** Holds the tenant name and logo for the whole app; the first value comes from the server render. */
export function BrandingProvider({ initial, children }: { initial: Branding; children: ReactNode }) {
  const [branding, setBranding] = useState<Branding>(initial);
  // Set during render so the first paint already uses the saved set name and size.
  setPack({ name: branding.setName, size: branding.setSize });

  const refresh = useCallback(async () => {
    setBranding(await fetchBranding("", { cache: "no-store" }));
  }, []);

  const value = useMemo<BrandingContextValue>(
    () => ({ ...branding, title: titleOf(branding), logoSrc: logoSrcOf(branding), refresh }),
    [branding, refresh],
  );
  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>;
}

const FALLBACK: BrandingContextValue = {
  ...NO_BRANDING,
  title: titleOf(NO_BRANDING),
  logoSrc: logoSrcOf(NO_BRANDING),
  refresh: async () => {},
};

/** Outside a provider (tests, error pages) the plain, unconfigured look is used. */
export const useBranding = () => useContext(BrandingContext) ?? FALLBACK;
