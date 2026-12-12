import { type ReportName, REPORT_NAMES } from "./report.types";

export type FieldKind = "date" | "select" | "text" | "customer" | "user";

export interface FilterField {
  key: string;
  label: string;
  kind: FieldKind;
  options?: { value: string; label: string }[];
  /** The report is not run until this has a value. */
  required?: boolean;
  /** Value used until the person changes it ("" means "all"). */
  initial?: string;
}

export interface ReportDef {
  name: ReportName;
  title: string;
  description: string;
  /** Only admins may open it (the API enforces the same). */
  adminOnly?: boolean;
  fields: FilterField[];
}

const opts = (...pairs: [string, string][]) => pairs.map(([value, label]) => ({ value, label }));
const FROM: FilterField = { key: "from", label: "From", kind: "date" };
const TO: FilterField = { key: "to", label: "To", kind: "date" };
const TOP: FilterField = { key: "top", label: "Show", kind: "select", initial: "25", options: opts(["10", "Top 10"], ["25", "Top 25"], ["50", "Top 50"], ["all", "All"]) };
const ISSUED_OR_ALL = opts(["ISSUED", "Issued only"], ["ALL", "Issued and cancelled"]);

export const REPORTS: readonly ReportDef[] = [
  {
    name: "sales-summary",
    title: "Sales summary",
    description: "Invoices, net sales, tax and total sales by day, week, month or year.",
    fields: [
      FROM,
      TO,
      { key: "groupBy", label: "Group by", kind: "select", initial: "month", options: opts(["day", "Day"], ["week", "Week"], ["month", "Month"], ["year", "Year"]) },
      { key: "status", label: "Invoices", kind: "select", initial: "ISSUED", options: ISSUED_OR_ALL },
    ],
  },
  {
    name: "sales-by-customer",
    title: "Sales by customer",
    description: "Top customers with invoice count, average invoice and lifetime value.",
    fields: [FROM, TO, TOP, { key: "sort", label: "Sort by", kind: "select", initial: "revenue", options: opts(["revenue", "Sales"], ["orders", "Invoices"]) }],
  },
  {
    name: "sales-by-product",
    title: "Sales by product",
    description: "Units and sales per product, best and slowest sellers, and products that did not sell.",
    fields: [FROM, TO, TOP, { key: "sort", label: "Sort by", kind: "select", initial: "revenue", options: opts(["revenue", "Sales"], ["units", "Units"]) }],
  },
  {
    name: "customer-ledger",
    title: "Customer statement",
    description: "One customer's invoices with a running balance, ready to print or send.",
    fields: [
      { key: "customerId", label: "Customer", kind: "customer", required: true },
      FROM,
      TO,
      { key: "status", label: "Invoices", kind: "select", initial: "ISSUED", options: ISSUED_OR_ALL },
    ],
  },
  {
    name: "stock-valuation",
    title: "Stock valuation",
    description: "Stock on hand valued at selling price.",
    fields: [
      { key: "q", label: "Product", kind: "text" },
      { key: "activeOnly", label: "Products", kind: "select", initial: "true", options: opts(["true", "Active only"], ["false", "Active and inactive"]) },
      { key: "hideZero", label: "Zero stock", kind: "select", initial: "false", options: opts(["false", "Show"], ["true", "Hide"]) },
      { key: "sort", label: "Sort by", kind: "select", initial: "name", options: opts(["name", "Name"], ["value", "Stock value"]) },
    ],
  },
  {
    name: "audit-trail",
    title: "Audit trail",
    description: "Who changed what and when. Admins only.",
    adminOnly: true,
    fields: [
      FROM,
      TO,
      { key: "entity", label: "Record type", kind: "select", initial: "", options: opts(["", "All"], ["invoice", "Invoice"], ["customer", "Customer"], ["product", "Product"], ["Setting", "Settings"], ["User", "User"]) },
      { key: "action", label: "Action", kind: "select", initial: "", options: opts(["", "All"], ["CREATE", "Create"], ["UPDATE", "Update"], ["DELETE", "Delete"], ["CANCEL", "Cancel"]) },
      { key: "userId", label: "User", kind: "user" },
    ],
  },
];

export const reportDef = (name: string): ReportDef | undefined => REPORTS.find((r) => r.name === name);
export const isReportName = (name: string): name is ReportName => (REPORT_NAMES as readonly string[]).includes(name);
