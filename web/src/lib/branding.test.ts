import { describe, expect, it, vi } from "vitest";
import { fetchBranding, logoSrcOf, NO_BRANDING, titleOf } from "./branding";

describe("branding helpers", () => {
  it("titles as app name alone until a tenant is set, then 'app - tenant'", () => {
    expect(titleOf(NO_BRANDING, "Invoice Manager")).toBe("Invoice Manager");
    expect(titleOf({ ...NO_BRANDING, tenantName: "Krg Traders" }, "Invoice Manager")).toBe("Invoice Manager - Krg Traders");
  });

  it("uses the bundled logo until one is uploaded, then the public logo address with its version", () => {
    expect(logoSrcOf(NO_BRANDING)).toBe("/nammasocials.png");
    expect(logoSrcOf({ tenantName: "K", hasLogo: true, logoVersion: "ab12" })).toBe("/api/v1/branding/logo?v=ab12");
  });

  it("reads the API answer, and treats every failure as 'not configured'", async () => {
    const ok = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { tenantName: "Krg", hasLogo: true, logoVersion: "v1" } }) });
    vi.stubGlobal("fetch", ok);
    expect(await fetchBranding("http://api")).toEqual({ tenantName: "Krg", hasLogo: true, logoVersion: "v1", setName: "Pack", setSize: 10 });
    expect(ok).toHaveBeenCalledWith("http://api/api/v1/branding", expect.anything());

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    expect(await fetchBranding("http://api")).toEqual(NO_BRANDING);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    expect(await fetchBranding("http://api")).toEqual(NO_BRANDING);
    vi.unstubAllGlobals();
  });
});
