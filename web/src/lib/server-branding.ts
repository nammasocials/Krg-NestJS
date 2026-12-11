import "server-only";
import { fetchBranding, type Branding } from "./branding";

/** Server-side read of the public branding, with a short timeout so a slow API never blocks a page. */
export function getBranding(): Promise<Branding> {
  const api = process.env.API_BASE_URL ?? "http://localhost:5000";
  return fetchBranding(api, { cache: "no-store", signal: AbortSignal.timeout(2000) });
}
