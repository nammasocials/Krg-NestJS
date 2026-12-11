import { describe, expect, it } from "vitest";
import { financialYearStart, formatInvoiceDate, todayIst } from "./format";

describe("invoice formats", () => {
  it("shows the stored UTC date as is", () => expect(formatInvoiceDate("2026-11-09T00:00:00.000Z")).toBe("9 Nov 2026"));
  it("empty for junk", () => expect(formatInvoiceDate("x")).toBe(""));
  it("India date rolls over at 18:30 UTC", () => {
    expect(todayIst(new Date("2026-11-09T18:29:00Z"))).toBe("2026-11-09");
    expect(todayIst(new Date("2026-11-09T18:30:00Z"))).toBe("2026-11-10");
  });
  it("financial year starts on 1 April", () => {
    expect(financialYearStart("2027-02-10")).toBe("2026-04-01");
    expect(financialYearStart("2026-04-01")).toBe("2026-04-01");
  });
});
