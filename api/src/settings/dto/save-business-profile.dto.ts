import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsInt, IsOptional, IsString, Length, Max, Min, Matches, MaxLength, Validate, ValidationArguments, ValidatorConstraint, ValidatorConstraintInterface } from "class-validator";
import { NAME_PATTERN } from "../../customers/dto/create-customer.dto";
import { normalizeGstin } from "../../customers/gstin";
import { IsGstin } from "../../customers/validators";
import { SET_SIZE_MAX, SET_SIZE_MIN } from "../../products/units";
import { normalizeTemplate, validateNumberTemplate } from "../../invoices/number-template";

@ValidatorConstraint({ name: "numberTemplate" })
class NumberTemplateRule implements ValidatorConstraintInterface {
  validate(value: unknown) {
    return typeof value === "string" && validateNumberTemplate(value) === null;
  }
  defaultMessage(args: ValidationArguments) {
    return `${args.property} ${validateNumberTemplate(String(args.value)) ?? "is not valid"}`;
  }
}

const trim = ({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value);
const upper = ({ value }: { value: unknown }) => (typeof value === "string" ? value.trim().toUpperCase() : value);

export const PREFIX_PATTERN = /^[A-Z0-9]{2,10}$/;

export class SaveBusinessProfileDto {
  @ApiProperty({ example: "Krg Traders" })
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  @Matches(NAME_PATTERN, { message: "name may contain letters, digits and . , & ' ( ) / + - only" })
  name!: string;

  @ApiProperty({ example: "29AAPFU0939F1ZR" })
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? normalizeGstin(value) : value))
  @IsGstin()
  gstin!: string;

  @ApiProperty({ example: "12 Market Road, Bengaluru 560001" })
  @Transform(trim)
  @IsString()
  @Length(5, 300)
  address!: string;

  @ApiProperty({ example: "KRG" })
  @Transform(upper)
  @IsString()
  @Matches(PREFIX_PATTERN, { message: "invoicePrefix must be 2 to 10 letters or digits" })
  invoicePrefix!: string;

  @ApiPropertyOptional({ example: "{PREFIX}/{FY}/{SEQ:5}", description: "Invoice number template; see docs/03 section 3.7" })
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? normalizeTemplate(value) : value))
  @IsOptional()
  @IsString()
  @Validate(NumberTemplateRule)
  invoiceNumberTemplate?: string;

  @ApiPropertyOptional({ example: "Pack", description: "What a set of items is called; left out keeps the current one" })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @Length(1, 20)
  @Matches(/^[A-Za-z0-9][A-Za-z0-9 ]*$/, { message: "setName may contain letters, digits and spaces only" })
  setName?: string;

  @ApiPropertyOptional({ example: 10, description: "Pieces in one set (2 to 1000); left out keeps the current one" })
  @IsOptional()
  @IsInt({ message: "setSize must be a whole number" })
  @Min(SET_SIZE_MIN, { message: `setSize must be at least ${SET_SIZE_MIN}` })
  @Max(SET_SIZE_MAX, { message: `setSize must be at most ${SET_SIZE_MAX}` })
  setSize?: number;

  @ApiPropertyOptional({ example: "Thank you for your business." })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(300)
  invoiceFooter?: string;
}
