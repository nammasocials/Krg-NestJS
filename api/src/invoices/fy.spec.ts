import { financialYearOf, financialYearStart, isRealDate, todayIst } from "./fy";

describe("financial year helpers", () => {
  it.each([
    ["2026-04-01", "2026-27"],
    ["2027-03-31", "2026-27"],
    ["2026-03-31", "2025-26"],
    ["2099-12-31", "2099-00"],
  ])("%s is in %s", (d, fy) => expect(financialYearOf(d)).toBe(fy));
  it("start of the year", () => expect(financialYearStart("2027-02-10")).toBe("2026-04-01"));
  it("today in India rolls over at 18:30 UTC", () => {
    expect(todayIst(new Date("2026-11-09T18:29:00Z"))).toBe("2026-11-09");
    expect(todayIst(new Date("2026-11-09T18:30:00Z"))).toBe("2026-11-10");
  });
  it.each([["2026-02-29", false], ["2028-02-29", true], ["2026-13-01", false], ["26-01-01", false]])("%s real=%s", (v, ok) =>
    expect(isRealDate(v)).toBe(ok),
  );
});
