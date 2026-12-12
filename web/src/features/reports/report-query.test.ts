import { describe, expect, it } from "vitest";
import { reportDef, REPORTS, isReportName } from "./report-config";
import { buildReportSearch, defaultFilters, financialYearStart, missingFilter, periodProblem, reportFileName, todayIst } from "./report-query";

const def = (name: string) => reportDef(name)!;

describe("report query", () => {
  it("knows India's date and financial year", () => {
    expect(todayIst(new Date("2026-12-12T20:00:00Z"))).toBe("2026-12-13"); // already the next day in India
    expect(financialYearStart("2026-12-12")).toBe("2026-04-01");
    expect(financialYearStart("2027-03-31")).toBe("2026-04-01");
    expect(financialYearStart("2027-04-01")).toBe("2027-04-01");
  });

  it("starts with this financial year and each report's own choices", () => {
    expect(defaultFilters(def("sales-summary"), "2026-12-12")).toEqual({ from: "2026-04-01", to: "2026-12-12", groupBy: "month", status: "ISSUED" });
    expect(defaultFilters(def("stock-valuation"), "2026-12-12")).toEqual({ q: "", activeOnly: "true", hideZero: "false", sort: "name" });
    expect(defaultFilters(def("customer-ledger"), "2026-12-12").customerId).toBe("");
  });

  it("sends only filters that have a value, and only the report's own", () => {
    const values = { ...defaultFilters(def("audit-trail"), "2026-12-12"), userId: "abc", stray: "x" };
    expect(buildReportSearch(def("audit-trail"), values)).toBe("?from=2026-04-01&to=2026-12-12&userId=abc");
    expect(buildReportSearch(def("stock-valuation"), { q: "  pen ", activeOnly: "true", hideZero: "", sort: "name" })).toBe("?q=pen&activeOnly=true&sort=name");
    expect(buildReportSearch(def("stock-valuation"), {})).toBe("");
  });

  it("will not run the statement until a customer is chosen", () => {
    expect(missingFilter(def("customer-ledger"), defaultFilters(def("customer-ledger")))).toBe("Customer");
    expect(missingFilter(def("customer-ledger"), { customerId: "64b64c2f9f1b2c0012345678" })).toBeNull();
    expect(missingFilter(def("sales-summary"), {})).toBeNull();
  });

  it("spots a period that runs backwards", () => {
    expect(periodProblem({ from: "2026-06-01", to: "2026-05-01" })).toMatch(/must not be after/);
    expect(periodProblem({ from: "2026-05-01", to: "2026-05-01" })).toBeNull();
    expect(periodProblem({ from: "", to: "2026-05-01" })).toBeNull();
  });

  it("names the file after the report and the day", () => {
    expect(reportFileName("sales-summary", "pdf", "2026-12-12")).toBe("sales-summary-2026-12-12.pdf");
    expect(reportFileName("audit-trail", "xlsx", "2026-12-12")).toBe("audit-trail-2026-12-12.xlsx");
  });

  it("has the six reports, the audit trail for admins only", () => {
    expect(REPORTS.map((r) => r.name)).toEqual(["sales-summary", "sales-by-customer", "sales-by-product", "customer-ledger", "stock-valuation", "audit-trail"]);
    expect(REPORTS.filter((r) => r.adminOnly).map((r) => r.name)).toEqual(["audit-trail"]);
    expect(isReportName("sales-summary")).toBe(true);
    expect(isReportName("nope")).toBe(false);
    expect(reportDef("nope")).toBeUndefined();
  });
});
