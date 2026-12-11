import { ApiProperty } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsString, Length } from "class-validator";

export class CancelInvoiceDto {
  @ApiProperty({ example: "Wrong customer chosen" })
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @Length(3, 300)
  reason!: string;
}
