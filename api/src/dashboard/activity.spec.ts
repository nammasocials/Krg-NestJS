import { describe as describeRow, type ActivityRow } from "./activity";

const row = (patch: Partial<ActivityRow>): ActivityRow => ({ entity: "customer", entityId: "abc", action: "CREATE", changedFields: [], ...patch });

describe("activity descriptions", () => {
  it("customer created", () =>
    expect(describeRow(row({ after: { name: "Sri Lakshmi" } }))).toEqual({ description: "Added customer Sri Lakshmi", redirectUrl: "/customer/abc" }));
  it("deleted things have no link and use the before name", () =>
    expect(describeRow(row({ action: "DELETE", before: { name: "Gone" } }))).toEqual({ description: "Deleted customer Gone", redirectUrl: undefined }));
  it("stock entries say so, and use a looked-up name when the row has none", () =>
    expect(describeRow(row({ entity: "Product", action: "UPDATE", changedFields: ["stock.qtyOnHand"], after: { stock: {} } }), "Pen")).toEqual({
      description: "Changed stock of product Pen",
      redirectUrl: "/product/abc",
    }));
  it("invoice issued / cancelled / e-way bill", () => {
    expect(describeRow(row({ entity: "invoice", after: { invoiceNo: "KRG/2026-27/00001" } })).description).toBe("Issued invoice KRG/2026-27/00001");
    expect(describeRow(row({ entity: "invoice", action: "CANCEL", after: { invoiceNo: "X/1" } })).description).toBe("Cancelled invoice X/1");
    expect(describeRow(row({ entity: "invoice", action: "UPDATE", changedFields: ["ewayBill.fileId"], after: { invoiceNo: "X/1" } })).description).toBe(
      "Updated the e-way bill of invoice X/1",
    );
  });
  it("settings and unknown entities", () => {
    expect(describeRow(row({ entity: "Setting", action: "UPDATE" }))).toEqual({ description: "Updated business details", redirectUrl: "/settings/business" });
    expect(describeRow(row({ entity: "user", action: "UPDATE" })).description).toBe("Update user");
  });
});
