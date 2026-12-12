import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsIn, IsMongoId, IsOptional, IsString, Matches, MaxLength } from "class-validator";
import { AUDIT_ACTIONS, type AuditAction } from "../../audit/audit-log.schema";
import { GROUP_BYS, type GroupBy } from "../report-periods";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const trim = ({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value);

export const TOPS = ["10", "25", "50", "all"] as const;
export const BOOLS = ["true", "false"] as const;

/** `from` and `to` are India calendar dates; both default to "this financial year up to today". */
export class DateRangeQuery {
  @ApiPropertyOptional({ example: "2026-04-01" }) @IsOptional() @Matches(DATE, { message: "from must be YYYY-MM-DD" }) from?: string;
  @ApiPropertyOptional({ example: "2027-03-31" }) @IsOptional() @Matches(DATE, { message: "to must be YYYY-MM-DD" }) to?: string;
}

export class SalesSummaryQuery extends DateRangeQuery {
  @ApiPropertyOptional({ enum: GROUP_BYS, default: "month" })
  @IsOptional()
  @IsIn(GROUP_BYS, { message: `groupBy must be one of ${GROUP_BYS.join(", ")}` })
  groupBy: GroupBy = "month";

  @ApiPropertyOptional({ enum: ["ISSUED", "ALL"], default: "ISSUED", description: "ALL also counts cancelled invoices." })
  @IsOptional()
  @IsIn(["ISSUED", "ALL"], { message: "status must be ISSUED or ALL" })
  status: "ISSUED" | "ALL" = "ISSUED";
}

export class SalesByCustomerQuery extends DateRangeQuery {
  @ApiPropertyOptional({ enum: TOPS, default: "25" }) @IsOptional() @IsIn(TOPS, { message: `top must be one of ${TOPS.join(", ")}` }) top: (typeof TOPS)[number] = "25";

  @ApiPropertyOptional({ enum: ["revenue", "orders"], default: "revenue" })
  @IsOptional()
  @IsIn(["revenue", "orders"], { message: "sort must be revenue or orders" })
  sort: "revenue" | "orders" = "revenue";
}

export class SalesByProductQuery extends DateRangeQuery {
  @ApiPropertyOptional({ enum: TOPS, default: "25" }) @IsOptional() @IsIn(TOPS, { message: `top must be one of ${TOPS.join(", ")}` }) top: (typeof TOPS)[number] = "25";

  @ApiPropertyOptional({ enum: ["revenue", "units"], default: "revenue" })
  @IsOptional()
  @IsIn(["revenue", "units"], { message: "sort must be revenue or units" })
  sort: "revenue" | "units" = "revenue";
}

export class CustomerLedgerQuery extends DateRangeQuery {
  @ApiProperty() @IsMongoId({ message: "customerId must be a valid id" }) customerId!: string;

  @ApiPropertyOptional({ enum: ["ISSUED", "ALL"], default: "ISSUED", description: "ALL also lists cancelled invoices (they do not change the balance)." })
  @IsOptional()
  @IsIn(["ISSUED", "ALL"], { message: "status must be ISSUED or ALL" })
  status: "ISSUED" | "ALL" = "ISSUED";
}

export class StockValuationQuery {
  @ApiPropertyOptional({ description: "Product name contains (case-insensitive)." })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: BOOLS, default: "true" }) @IsOptional() @IsIn(BOOLS, { message: "activeOnly must be true or false" }) activeOnly: (typeof BOOLS)[number] = "true";
  @ApiPropertyOptional({ enum: BOOLS, default: "false" }) @IsOptional() @IsIn(BOOLS, { message: "hideZero must be true or false" }) hideZero: (typeof BOOLS)[number] = "false";

  @ApiPropertyOptional({ enum: ["name", "value"], default: "name" })
  @IsOptional()
  @IsIn(["name", "value"], { message: "sort must be name or value" })
  sort: "name" | "value" = "name";
}

export class AuditTrailQuery extends DateRangeQuery {
  @ApiPropertyOptional({ description: "customer, invoice, product, Setting or User (case-insensitive)." })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  entity?: string;

  @ApiPropertyOptional({ enum: AUDIT_ACTIONS })
  @IsOptional()
  @IsIn(AUDIT_ACTIONS, { message: `action must be one of ${AUDIT_ACTIONS.join(", ")}` })
  action?: AuditAction;

  @ApiPropertyOptional() @IsOptional() @IsMongoId({ message: "userId must be a valid id" }) userId?: string;
}
