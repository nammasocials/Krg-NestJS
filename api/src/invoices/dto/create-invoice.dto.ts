import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsMongoId, IsOptional, IsString, Matches, Max, Min, ValidateNested } from "class-validator";

export const MAX_LINES = 50;
export const MAX_LINE_QTY = 100_000;

export class InvoiceLineDto {
  @ApiProperty() @IsMongoId({ message: "productId must be a valid id" }) productId!: string;

  @ApiProperty({ description: "In the product's own unit (pieces or packs)." })
  @Type(() => Number)
  @IsInt({ message: "quantity must be a whole number" })
  @Min(1)
  @Max(MAX_LINE_QTY)
  quantity!: number;
}

export class CreateInvoiceDto {
  @ApiProperty() @IsMongoId({ message: "customerId must be a valid id" }) customerId!: string;

  @ApiPropertyOptional({ example: "2026-11-09", description: "Defaults to today (India). Not in the future; same financial year." })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "invoiceDate must be a date written as YYYY-MM-DD" })
  invoiceDate?: string;

  @ApiProperty({ type: [InvoiceLineDto] })
  @IsArray()
  @ArrayMinSize(1, { message: "items must have at least 1 line" })
  @ArrayMaxSize(MAX_LINES, { message: `items can have at most ${MAX_LINES} lines` })
  @ValidateNested({ each: true })
  @Type(() => InvoiceLineDto)
  items!: InvoiceLineDto[];
}
