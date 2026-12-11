export type SupplyType = "INTRA" | "INTER";
export type InvoiceStatus = "ISSUED" | "CANCELLED";

export interface InvoiceItem {
  lineNo: number;
  productId: string;
  name: string;
  hsnCode: string;
  unit: "PIECE" | "PACK";
  quantity: number;
  stockQuantity: number;
  /** Paise per unit. */
  unitPrice: number;
  taxableAmount: number;
  gstRate: number;
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  lineTotal: number;
}

export interface InvoiceTotals {
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  grandTotal: number;
}

export interface Invoice {
  id: string;
  invoiceNo: string;
  /** UTC midnight of the India date of issue. */
  invoiceDate: string;
  financialYear: string;
  status: InvoiceStatus;
  supplyType: SupplyType;
  customerId: string;
  customer: {
    name: string;
    gstin: string;
    stateCode: string;
    address: { line: string; city: string; pincode: string };
    email?: string;
    phone?: string;
  };
  items: InvoiceItem[];
  totals: InvoiceTotals;
  ewayBill?: { mime: string; size: number };
  cancelledAt?: string;
  cancelReason?: string;
  notes?: string;
  createdAt: string;
}

export interface InvoiceListItem {
  id: string;
  invoiceNo: string;
  invoiceDate: string;
  status: InvoiceStatus;
  supplyType: SupplyType;
  customerId: string;
  customerName: string;
  itemCount: number;
  grandTotal: number;
  hasEwayBill: boolean;
}

export interface InvoicePage {
  items: InvoiceListItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface InvoiceInput {
  customerId: string;
  invoiceDate?: string;
  items: { productId: string; quantity: number }[];
}
