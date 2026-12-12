import { APP_NAME, LOGO_SRC } from "@/config/constants";
import { DEFAULT_PACK } from "./pack-config";

/** What `GET /branding` (public) returns. */
export interface Branding {
  tenantName: string | null;
  hasLogo: boolean;
  logoVersion: string | null;
  setName?: string;
  setSize?: number;
}

export const NO_BRANDING: Branding = { tenantName: null, hasLogo: false, logoVersion: null, setName: DEFAULT_PACK.name, setSize: DEFAULT_PACK.size };

/** "{app name} - {tenant name}" once the business is set up, otherwise just the app name. */
export const titleOf = (b: Branding, appName: string = APP_NAME) => (b.tenantName ? `${appName} - ${b.tenantName}` : appName);

/** The uploaded logo (public address, version in the query so a new upload shows at once), or the bundled default. */
export const logoSrcOf = (b: Branding) => (b.hasLogo ? `/api/v1/branding/logo?v=${encodeURIComponent(b.logoVersion ?? "0")}` : LOGO_SRC);

/** Reads the public branding; any failure means "not configured" so pages still render. */
export async function fetchBranding(baseUrl: string, init?: RequestInit): Promise<Branding> {
  try {
    const res = await fetch(`${baseUrl}/api/v1/branding`, { ...init, headers: { Accept: "application/json" } });
    if (!res.ok) return NO_BRANDING;
    const body = (await res.json()) as { data?: Partial<Branding> };
    const d = body.data ?? {};
    return { tenantName: d.tenantName ?? null, hasLogo: !!d.hasLogo, logoVersion: d.logoVersion ?? null, setName: d.setName || DEFAULT_PACK.name, setSize: d.setSize ?? DEFAULT_PACK.size };
  } catch {
    return NO_BRANDING;
  }
}
