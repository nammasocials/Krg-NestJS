import { ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import { IsIn, IsInt, IsMongoId, IsOptional, IsString, Matches, Max, MaxLength, Min } from "class-validator";
import { INVOICE_STATUSES, type InvoiceStatus } from "../invoice.schema";

export const PAGE_SIZES = [10, 25, 50] as const;
export const SORTS = ["invoiceDate", "-invoiceDate", "grandTotal", "-grandTotal"] as const;
export type InvoiceSort = (typeof SORTS)[number];

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class ListInvoicesQuery {
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000) page: number = 1;

  @ApiPropertyOptional({ enum: PAGE_SIZES, default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsIn(PAGE_SIZES, { message: `pageSize must be one of ${PAGE_SIZES.join(", ")}` })
  pageSize: number = 10;

  @ApiPropertyOptional({ description: "Invoice number or customer name (contains, case-insensitive)." })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: INVOICE_STATUSES })
  @IsOptional()
  @IsIn(INVOICE_STATUSES, { message: `status must be one of ${INVOICE_STATUSES.join(", ")}` })
  status?: InvoiceStatus;

  @ApiPropertyOptional() @IsOptional() @IsMongoId({ message: "customerId must be a valid id" }) customerId?: string;

  @ApiPropertyOptional({ example: "2026-04-01" }) @IsOptional() @Matches(DATE, { message: "from must be YYYY-MM-DD" }) from?: string;
  @ApiPropertyOptional({ example: "2027-03-31" }) @IsOptional() @Matches(DATE, { message: "to must be YYYY-MM-DD" }) to?: string;

  @ApiPropertyOptional({ enum: SORTS, default: "-invoiceDate" })
  @IsOptional()
  @IsIn(SORTS, { message: `sort must be one of ${SORTS.join(", ")}` })
  sort: InvoiceSort = "-invoiceDate";
}
