import type { BusinessProfile, BusinessProfileInput } from "@/features/settings/business.types";
import type { ApiClient } from "./client";

const BASE = "/settings/business-profile";

export function createSettingsApi(client: Pick<ApiClient, "request" | "requestBlob">) {
  return {
    /** Rejects with ApiError status 404 (code BUSINESS_PROFILE_MISSING) when never saved. */
    getBusinessProfile: () => client.request<BusinessProfile>(BASE),
    saveBusinessProfile: (input: BusinessProfileInput) =>
      client.request<BusinessProfile>(BASE, { method: "PUT", body: input }),
    uploadLogo: (file: Blob) => {
      const form = new FormData();
      form.append("file", file);
      return client.request<unknown>(`${BASE}/logo`, { method: "PUT", body: form });
    },
    getLogoBlob: () => client.requestBlob(`${BASE}/logo`),
    removeLogo: () => client.request<void>(`${BASE}/logo`, { method: "DELETE" }),
  };
}

export type SettingsApi = ReturnType<typeof createSettingsApi>;
