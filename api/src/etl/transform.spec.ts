import { Types } from "mongoose";
import {
  highestSequences, legacyDate, mapCustomer, mapInvoice, mapProduct, mapStock, mapUser, rupeesToPaise, splitAddress,
} from "./transform";
import { decodeExport, parseRows } from "./read-export";

describe("rupeesToPaise", () => {
  it.each([[12.5, 1250], [0.1, 10], [1250.5, 125050], [0.005, 1], [0.004, 0], [19.999, 2000], [100, 10000], [8.2, 820]])("%s", (rupees, paise) =>
    expect(rupeesToPaise(rupees)).toBe(paise),
  );
});

describe("legacyDate", () => {
  it("keeps the India date and converts the time to UTC", () => {
    const d = legacyDate("2026-02-25T01:15:30.123")!;
    expect(d.date).toBe("2026-02-25");
    expect(d.at.toISOString()).toBe("2026-02-24T19:45:30.000Z");
  });
  it("junk is null", () => expect(legacyDate("nope")).toBeNull());
});

describe("splitAddress", () => {
  it("line, city and pincode", () =>
    expect(splitAddress("12 Market Road, Gandhi Nagar, Mysuru - 570001")).toEqual({ line: "12 Market Road, Gandhi Nagar", city: "Mysuru", pincode: "570001", guessed: false }));
  it("pincode first or glued to the city", () =>
    expect(splitAddress("1 Main St, Chennai 600001")).toMatchObject({ city: "Chennai", pincode: "600001" }));
  it("no pincode is a guess", () => expect(splitAddress("Some shop, Hubli")).toMatchObject({ city: "Hubli", pincode: "000000", guessed: true }));
  it("no commas is a guess", () => expect(splitAddress("Just one line 560001")).toMatchObject({ line: "Just one line", city: "Unknown", pincode: "560001", guessed: true }));
});

describe("mapUser", () => {
  const hash = "d".repeat(128);
  const row = { UserCode: "u1", Username: "Anand", Password: hash.toUpperCase(), FullName: " Krg Admin ", UserType: 2, CreatedOn: "2026-01-01T10:00:00" };
  it("maps role and keeps the hash as a legacy hash", () =>
    expect(mapUser(row)).toMatchObject({ ok: true, value: { username: "Anand", passwordHash: `sha512$${hash}`, role: "ADMIN", fullName: "Krg Admin", legacyId: "u1" } }));
  it("keeps no hash for a legacy super admin (the license password is used instead)", () =>
    expect(mapUser({ ...row, UserType: 1 })).toMatchObject({ ok: true, value: { role: "SUPER_ADMIN", passwordHash: "" } }));
  it.each([["short name", { Username: "Bob" }], ["bad hash", { Password: "abc" }], ["bad type", { UserType: 9 }]])("rejects %s", (_n, patch) =>
    expect(mapUser({ ...row, ...patch }).ok).toBe(false));
});

describe("mapCustomer", () => {
  const row = {
    CustomerCode: "c1", CustomerName: " Sri Lakshmi ", CustomerEmail: "A@Example.com", ContactNo: "+91 98765 43210", SecnContactNo: "123",
    CustomerAddress: "12 Road, Mysuru 570001", GST: "27aapfu0939f1zv", CreatedOn: "2026-01-01T10:00:00",
  };
  it("normalises and warns about what was dropped", () => {
    const m = mapCustomer(row);
    expect(m).toMatchObject({ ok: true, value: { name: "Sri Lakshmi", email: "a@example.com", phone: "9876543210", gstin: "27AAPFU0939F1ZV", stateCode: "27", address: { city: "Mysuru", pincode: "570001" } } });
    expect(m.ok && m.warnings.join()).toContain("alternate phone");
  });
  it.each([["phone", { ContactNo: "12" }], ["gstin", { GST: "XYZ" }], ["state", { GST: "00AAPFU0939F1ZV" }], ["email", { CustomerEmail: " " }]])("rejects bad %s", (_n, patch) =>
    expect(mapCustomer({ ...row, ...patch }).ok).toBe(false));
});

describe("mapProduct", () => {
  const row = { ProductCode: "p1", ProductName: "Rice", UnitType: 2, UnitCost: 1250.5, HSNCode: "10063020", CentralGstPer: 2.5, StateGstPer: 2.5, CurrentStock: 30, isActive: true, CreatedOn: "2026-01-01T10:00:00" };
  it("sums GST, converts price and unit", () =>
    expect(mapProduct(row)).toMatchObject({ ok: true, value: { unit: "PACK", unitPrice: 125050, gstRate: 5, stock: { qtyOnHand: 30 } } }));
  it("warns when central and state differ", () => {
    const m = mapProduct({ ...row, CentralGstPer: 6, StateGstPer: 6 });
    expect(m.ok && m.value.gstRate).toBe(12);
    expect(mapProduct({ ...row, CentralGstPer: 3, StateGstPer: 6 }).ok).toBe(false); // 9 is not a slab
  });
  it("no unit type means pieces; bad stock becomes 0 with a warning", () => {
    const m = mapProduct({ ...row, UnitType: undefined, CurrentStock: -4 });
    expect(m).toMatchObject({ ok: true, value: { unit: "PIECE", stock: { qtyOnHand: 0 } } });
    expect(m.ok && m.warnings).toHaveLength(1);
  });
  it.each([["hsn", { HSNCode: "12" }], ["unit type", { UnitType: 7 }], ["name", { ProductName: "" }]])("rejects bad %s", (_n, patch) =>
    expect(mapProduct({ ...row, ...patch }).ok).toBe(false));
});

describe("mapStock", () => {
  const r = (id: string, qty: number, type: number, at: string, product = "p1") => ({ StockTnxId: id, ProductCode: product, Quantity: qty, TxnType: type, CreatedOn: at });
  it("first In is OPENING; Out is negative; balances run in time order", () => {
    const { movements, rejected } = mapStock([
      r("3", 4, 2, "2026-01-03T10:00:00"),
      r("1", 10, 1, "2026-01-01T10:00:00"),
      r("2", 5, 1, "2026-01-02T10:00:00"),
    ]);
    expect(rejected).toEqual([]);
    expect(movements.map((m) => [m.type, m.quantity, m.balanceAfter])).toEqual([["OPENING", 10, 10], ["STOCK_IN", 5, 15], ["SALE", -4, 11]]);
  });
  it("normalises the sign by type and counts mismatches", () => {
    const { movements } = mapStock([r("1", -10, 1, "2026-01-01T10:00:00"), r("2", 3, 2, "2026-01-02T10:00:00")]);
    expect(movements.map((m) => m.quantity)).toEqual([10, -3]);
    expect(movements.filter((m) => m.signMismatch)).toHaveLength(2);
  });
  it("rejects a row that takes the balance below zero, zero quantities and unknown types", () => {
    const { movements, rejected } = mapStock([
      r("1", 2, 1, "2026-01-01T10:00:00"), r("2", 5, 2, "2026-01-02T10:00:00"), r("3", 0, 1, "2026-01-03T10:00:00"), r("4", 1, 9, "2026-01-04T10:00:00"),
    ]);
    expect(movements).toHaveLength(1);
    expect(rejected.map((x) => x.id)).toEqual(["2", "3", "4"]);
  });
});

describe("mapInvoice", () => {
  const customer = { id: new Types.ObjectId(), name: "C", gstin: "27AAPFU0939F1ZV", stateCode: "27", email: "a@b.co", phone: "9876543210", address: { line: "l", city: "c", pincode: "570001" } };
  const pid = new Types.ObjectId();
  const products = new Map([["p1", { id: pid, name: "Rice", unit: "PACK" as const }]]);
  const inv = { InvoiceCode: "i1", InvoiceNo: "INV-001", CustomerCode: "c1", TotalCost: 2626.05, CreatedOn: "2026-02-25T10:00:00" };
  const item = { ItemCode: "x", InvoiceCode: "i1", ProductCode: "p1", UnitCost: 1250.5, Quantity: 2, Cost: 2501, HSNCode: "10063020", CentralGst: 2.5, CentralGstAmount: 62.53, StateGst: 2.5, StateGstAmount: 62.53, NetProductAmount: 2626.06 };
  it("keeps the stored amounts in paise and the legacy number", () => {
    const m = mapInvoice(inv, [item], customer, products);
    expect(m.ok).toBe(true);
    if (!m.ok) return;
    expect(m.value.invoiceNo).toBe("INV-001");
    expect(m.value.invoiceDate.toISOString()).toBe("2026-02-25T00:00:00.000Z");
    expect(m.value.financialYear).toBe("2025-26");
    expect(m.value.items[0]).toMatchObject({ quantity: 2, stockQuantity: 20, unitPrice: 125050, taxableAmount: 250100, cgstAmount: 6253, gstRate: 5, unit: "PACK" });
    expect(m.value.totals).toEqual({ subtotal: 250100, cgst: 6253, sgst: 6253, igst: 0, roundOff: 262605 - 262606, grandTotal: 262605 });
  });
  it("rejects missing customer, no lines and bad dates; warns on an unknown product", () => {
    expect(mapInvoice(inv, [item], undefined, products).ok).toBe(false);
    expect(mapInvoice(inv, [], customer, products).ok).toBe(false);
    expect(mapInvoice({ ...inv, CreatedOn: "x" }, [item], customer, products).ok).toBe(false);
    const m = mapInvoice(inv, [{ ...item, ProductCode: "zzz" }], customer, products);
    expect(m.ok && m.warnings.join()).toContain("not migrated");
  });
});

describe("highestSequences", () => {
  it("only counts numbers in the new shape", () =>
    expect([...highestSequences(["KRG/2026-27/00012", "KRG/2026-27/00003", "INV-9", "KRG/2025-26/00100"])]).toEqual([["2026-27", 12], ["2025-26", 100]]));
});

describe("export file reading", () => {
  it("decodes UTF-8 with and without a BOM, and UTF-16", () => {
    expect(decodeExport(Buffer.from("[1]"))).toBe("[1]");
    expect(decodeExport(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("[1]")]))).toBe("[1]");
    expect(decodeExport(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("[1]", "utf16le")]))).toBe("[1]");
  });
  it("empty means no rows; junk is explained", () => {
    expect(parseRows("  \n", "x.json")).toEqual([]);
    expect(() => parseRows("[1,", "x.json")).toThrow(/x.json is not valid JSON/);
    expect(() => parseRows("{}", "x.json")).toThrow(/array/);
  });
});
