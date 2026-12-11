import type { AuditAction } from "../audit/audit-log.schema";

export interface ActivityRow {
  entity: string;
  entityId: string;
  action: AuditAction;
  changedFields: string[];
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}

export interface Described {
  description: string;
  /** Where the web app shows the thing; absent when it no longer exists or has no page. */
  redirectUrl?: string;
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

/** The name or number of the thing, from whichever snapshot has it. */
export function labelOf(row: ActivityRow, lookedUp?: string): string | undefined {
  const entity = row.entity.toLowerCase();
  const key = entity === "invoice" ? "invoiceNo" : "name";
  return str(row.after?.[key]) ?? str(row.before?.[key]) ?? lookedUp;
}

const FILE_FIELDS = new Set(["logo.fileId", "logo.mime", "logo.size", "image.fileId", "image.mime", "image.size", "ewayBill.fileId", "ewayBill.mime", "ewayBill.size"]);

/** One sentence for the feed ("Cancelled invoice KRG/2026-27/00004"). */
export function describe(row: ActivityRow, lookedUp?: string): Described {
  const entity = row.entity.toLowerCase();
  const label = labelOf(row, lookedUp);
  const named = label ? ` ${label}` : "";
  const url = (base: string) => (row.action === "DELETE" ? undefined : `${base}/${row.entityId}`);

  switch (entity) {
    case "customer":
      return {
        description: `${{ CREATE: "Added", UPDATE: "Updated", DELETE: "Deleted", CANCEL: "Cancelled" }[row.action]} customer${named}`,
        redirectUrl: url("/customer"),
      };
    case "product": {
      const stock = row.changedFields.includes("stock.qtyOnHand");
      const verb = row.action === "UPDATE" && stock ? "Changed stock of" : { CREATE: "Added", UPDATE: "Updated", DELETE: "Deleted", CANCEL: "Cancelled" }[row.action];
      return { description: `${verb} product${named}`, redirectUrl: url("/product") };
    }
    case "invoice": {
      const only = row.changedFields.length > 0 && row.changedFields.every((f) => FILE_FIELDS.has(f) || f === "ewayBill");
      const verb =
        row.action === "CREATE" ? "Issued" : row.action === "CANCEL" ? "Cancelled" : only ? "Updated the e-way bill of" : "Updated";
      return { description: `${verb} invoice${named}`, redirectUrl: `/invoice/${row.entityId}` };
    }
    case "setting":
      return { description: "Updated business details", redirectUrl: "/settings/business" };
    default:
      return { description: `${row.action[0]}${row.action.slice(1).toLowerCase()} ${row.entity}${named}` };
  }
}
