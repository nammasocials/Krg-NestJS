/**
 * Rows as exported from the old SQL Server database with `etl/export-legacy.sql` (`FOR JSON PATH`):
 * property names are the column names; `varbinary` columns arrive as base64 text; `datetime` columns
 * as `2026-02-25T10:15:30.123` (no time zone: the old server ran on India time).
 */
export interface LegacyUserType { UserTypeId: number; UserTypeName: string }
export interface LegacyUser { UserCode: string; Username: string; Password: string; FullName: string; UserType: number; CreatedOn: string }
export interface LegacyCustomer {
  CustomerCode: string; CustomerName: string; CustomerEmail: string; ContactNo: string; SecnContactNo?: string | null;
  CustomerAddress: string; GST: string; CustomerLogo?: string | null; CustomerLogoMime?: string | null;
  CreatedOn: string; CreatedBy?: string | null; ModifiedOn?: string | null;
}
export interface LegacyProduct {
  ProductCode: string; ProductName: string; UnitType?: number | null; UnitCost: number; HSNCode: string;
  CentralGstPer: number; StateGstPer: number; CurrentStock: number; ProductLogo?: string | null; ProductLogoMime?: string | null;
  isActive: boolean; CreatedOn: string; CreatedBy?: string | null; ModifiedOn?: string | null;
}
export interface LegacyStockRow { StockTnxId: string; ProductCode: string; Quantity: number; TxnType: number; CreatedOn: string; CreatedBy?: string | null }
export interface LegacyInvoice {
  InvoiceCode: string; InvoiceNo: string; CustomerCode: string; isEwayBillAvailable?: boolean; EWayBillLogo?: string | null;
  EWayBillLogoMime?: string | null; GST?: string | null; TotalCost: number; CreatedOn: string; CreatedBy?: string | null;
}
export interface LegacyInvoiceItem {
  ItemCode: string; InvoiceCode: string; ProductCode: string; UnitCost: number; Quantity: number; Cost: number; HSNCode: string;
  CentralGst: number; CentralGstAmount: number; StateGst: number; StateGstAmount: number; NetProductAmount: number;
}

export interface LegacyData {
  users: LegacyUser[];
  customers: LegacyCustomer[];
  products: LegacyProduct[];
  stock: LegacyStockRow[];
  invoices: LegacyInvoice[];
  invoiceItems: LegacyInvoiceItem[];
}

/** File names read from the export folder. */
export const LEGACY_FILES = {
  users: "InvUser.json",
  customers: "InvCustomers.json",
  products: "InvProducts.json",
  stock: "InvProducts_Stock.json",
  invoices: "InvInvoice.json",
  invoiceItems: "InvInvoice_Items.json",
} as const;
