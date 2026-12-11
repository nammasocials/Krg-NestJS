import { ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsOptional, IsString, MaxLength } from "class-validator";

/** The only parts of an issued invoice that may change: lines, prices, tax and number are locked. */
export class UpdateInvoiceDto {
  @ApiPropertyOptional({ example: "Delivered to the Mysuru branch", description: "Printed under the footer. Empty text clears it." })
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}
