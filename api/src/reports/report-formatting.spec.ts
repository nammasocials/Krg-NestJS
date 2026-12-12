import { BadRequestException } from "@nestjs/common";
import { formatCell, guardFormula } from "./report-format";
import { bucketOf, istInstantBounds, MAX_RANGE_DAYS, resolveRange, safeFilePart, weekStart } from "./report-periods";
import { sheetName, xlsxValue } from "./report-xlsx.service";

const col = (type: "text" | "money" | "int" | "date" | "datetime") => ({ key: "k", label: "K", type });

describe("report periods", () => {
  it("puts a day in its day, week (Monday start), month and year", () => {
    expect(bucketOf("2026-12-12", "day")).toEqual({ key: "2026-12-12", label: "12 Dec 2026" });
    expect(bucketOf("2026-12-12", "month")).toEqual({ key: "2026-12", label: "Dec 2026" });
    expect(bucketOf("2026-12-12", "year")).toEqual({ key: "2026", label: "2026" });
    // 12 Dec 2026 is a Saturday: its week runs Monday 7 Dec to Sunday 13 Dec.
    expect(bucketOf("2026-12-12", "week")).toEqual({ key: "2026-12-07", label: "07 Dec 2026 to 13 Dec 2026" });
  });

  it("starts the week on Monday, also across a month and a year", () => {
    expect(weekStart("2026-12-07")).toBe("2026-12-07"); // a Monday
    expect(weekStart("2026-12-13")).toBe("2026-12-07"); // the Sunday before the next Monday
    expect(weekStart("2027-01-01")).toBe("2026-12-28"); // Friday; the week began in December
    expect(bucketOf("2027-01-01", "week").label).toBe("28 Dec 2026 to 03 Jan 2027");
  });

  it("keeps the financial-year boundary between months", () => {
    expect(bucketOf("2027-03-31", "month").key).toBe("2027-03");
    expect(bucketOf("2027-04-01", "month").key).toBe("2027-04");
  });

  it("defaults to this financial year up to today", () => {
    expect(resolveRange(undefined, undefined, "2026-12-12")).toEqual({ from: "2026-04-01", to: "2026-12-12" });
    expect(resolveRange(undefined, undefined, "2027-02-01")).toEqual({ from: "2026-04-01", to: "2027-02-01" });
    expect(resolveRange("2026-05-01", "2026-05-31", "2026-12-12")).toEqual({ from: "2026-05-01", to: "2026-05-31" });
  });

  it("rejects an impossible date, a reversed period and one longer than five years", () => {
    expect(() => resolveRange("2026-02-30", "2026-03-01")).toThrow(BadRequestException);
    const problem = (fn: () => unknown): unknown => {
      try {
        fn();
      } catch (err) {
        return (err as BadRequestException).getResponse();
      }
      return null;
    };
    expect(problem(() => resolveRange("2026-06-01", "2026-05-01"))).toMatchObject({ message: ["from cannot be after to"] });
    expect(problem(() => resolveRange("2015-01-01", "2026-01-01"))).toMatchObject({ message: ["the period can be at most 5 years"] });
    expect(MAX_RANGE_DAYS).toBeGreaterThanOrEqual(5 * 365);
  });

  it("covers whole India days when filtering time-stamped rows", () => {
    const b = istInstantBounds({ from: "2026-12-12", to: "2026-12-12" });
    expect(b.$gte.toISOString()).toBe("2026-12-11T18:30:00.000Z");
    expect(b.$lt.toISOString()).toBe("2026-12-12T18:30:00.000Z");
  });

  it("makes a safe file name", () => {
    expect(safeFilePart("sales summary/../2026")).toBe("sales-summary-..-2026");
    expect(safeFilePart("///")).toBe("report");
  });
});

describe("report cells", () => {
  it("prints money the Indian way and dates as words", () => {
    expect(formatCell(col("money"), 12345678)).toBe("1,23,456.78");
    expect(formatCell(col("money"), 0)).toBe("0.00");
    expect(formatCell(col("int"), 1234567)).toBe("12,34,567");
    expect(formatCell(col("date"), "2026-12-12")).toBe("12\u00a0Dec\u00a02026"); // no-break spaces
    expect(formatCell(col("datetime"), "2026-12-12T08:35:00.000Z").replace(/\u00a0/g, " ")).toBe("12 Dec 2026, 14:05");
    expect(formatCell(col("text"), null)).toBe("");
  });

  it("keeps spreadsheet numbers as numbers, with money in rupees", () => {
    expect(xlsxValue(col("money"), 12345)).toBe(123.45);
    expect(xlsxValue(col("int"), 7)).toBe(7);
    expect(xlsxValue(col("date"), "2026-12-12")).toEqual(new Date("2026-12-12T00:00:00.000Z"));
    expect(xlsxValue(col("text"), null)).toBeNull();
  });

  it("stops text being read as a formula", () => {
    expect(guardFormula("=SUM(A1:A9)")).toBe("'=SUM(A1:A9)");
    expect(guardFormula("+91 98765")).toBe("'+91 98765");
    expect(guardFormula("-cmd")).toBe("'-cmd");
    expect(guardFormula("@user")).toBe("'@user");
    expect(guardFormula("Normal Co")).toBe("Normal Co");
    expect(xlsxValue(col("text"), "=1+1")).toBe("'=1+1");
  });

  it("makes a valid worksheet name", () => {
    expect(sheetName("Sales: by [customer]/product?")).not.toMatch(/[:\\/?*[\]]/);
    expect(sheetName("x".repeat(60))).toHaveLength(31);
  });
});
