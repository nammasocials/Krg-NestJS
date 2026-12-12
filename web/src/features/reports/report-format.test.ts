import { describe, expect, it } from "vitest";
import { formatReportCell, formatReportDate, formatReportDateTime } from "./report-format";
import type { ReportColumn } from "./report.types";

const col = (type: ReportColumn["type"]): ReportColumn => ({ key: "k", label: "K", type });

describe("report cells", () => {
  it("shows money in rupees with Indian grouping", () => {
    expect(formatReportCell(col("money"), 12345678)).toBe("₹1,23,456.78");
    expect(formatReportCell(col("money"), 0)).toBe("₹0.00");
  });

  it("shows counts with Indian grouping", () => {
    expect(formatReportCell(col("int"), 1234567)).toBe("12,34,567");
    expect(formatReportCell(col("int"), 0)).toBe("0");
  });

  it("shows dates and India time", () => {
    expect(formatReportDate("2026-12-12")).toBe("12 Dec 2026");
    expect(formatReportCell(col("date"), "2027-03-01")).toBe("01 Mar 2027");
    expect(formatReportDateTime("2026-12-12T08:35:00.000Z")).toBe("12 Dec 2026, 14:05");
    expect(formatReportDateTime("2026-12-12T18:45:00.000Z")).toBe("13 Dec 2026, 00:15");
  });

  it("leaves empty cells empty and text as it is", () => {
    expect(formatReportCell(col("money"), null)).toBe("");
    expect(formatReportCell(col("text"), undefined)).toBe("");
    expect(formatReportCell(col("text"), "Krg & Sons")).toBe("Krg & Sons");
  });
});
