import { describe, expect, it } from "vitest";
import { moduleTabs } from "./module-tabs";

const keys = (p: string) => moduleTabs("/customer", p).tabs.map((t) => t.key);
const active = (p: string) => moduleTabs("/customer", p).active;

describe("moduleTabs", () => {
  it("shows Overview, List and Add when no record is open", () => {
    for (const p of ["/customer", "/customer/", "/customer/list", "/customer/new"]) expect(keys(p)).toEqual(["overview", "list", "add"]);
  });
  it("adds View and Edit only on a record's pages, pointing at that record", () => {
    expect(keys("/customer/abc123")).toEqual(["overview", "list", "add", "view", "edit"]);
    const { tabs } = moduleTabs("/customer", "/customer/abc123/edit");
    expect(tabs.find((t) => t.key === "view")?.href).toBe("/customer/abc123");
    expect(tabs.find((t) => t.key === "edit")?.href).toBe("/customer/abc123/edit");
  });
  it("marks the current tab", () => {
    expect(active("/customer")).toBe("overview");
    expect(active("/customer/list")).toBe("list");
    expect(active("/customer/new")).toBe("add");
    expect(active("/customer/abc123")).toBe("view");
    expect(active("/customer/abc123/edit")).toBe("edit");
    expect(active("/customer/abc123/stock")).toBe("view");
  });
});
