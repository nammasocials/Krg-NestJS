import { formatDate, inr } from "./invoice-pdf.service";

describe("invoice pdf formatting", () => {
  it("groups rupees the Indian way", () => {
    expect(inr(0)).toBe("0.00");
    expect(inr(5)).toBe("0.05");
    expect(inr(15000)).toBe("150.00");
    expect(inr(99999)).toBe("999.99");
    expect(inr(100000)).toBe("1,000.00");
    expect(inr(12345678)).toBe("1,23,456.78");
    expect(inr(1234567890)).toBe("1,23,45,678.90");
    expect(inr(-50)).toBe("-0.50");
  });

  it("formats the stored UTC-midnight date as the India calendar date", () => {
    expect(formatDate(new Date("2026-12-12T00:00:00.000Z"))).toBe("12 Dec 2026");
    expect(formatDate(new Date("2027-03-01T00:00:00.000Z"))).toBe("01 Mar 2027");
  });
});
