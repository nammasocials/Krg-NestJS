import { describe, expect, it, vi } from "vitest";
import { createInvoicesApi } from "./invoices";

describe("invoices api", () => {
  it("getPdfBlob asks for the invoice's pdf as a blob", async () => {
    const blob = new Blob(["%PDF-"]);
    const client = { request: vi.fn(), requestBlob: vi.fn().mockResolvedValue(blob) };
    expect(await createInvoicesApi(client).getPdfBlob("abc123")).toBe(blob);
    expect(client.requestBlob).toHaveBeenCalledWith("/invoices/abc123/pdf");
  });
});
