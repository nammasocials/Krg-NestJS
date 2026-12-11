import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsBoolean, IsIn, IsOptional, IsString, Length, Matches } from "class-validator";
import { PASSWORD_MESSAGE, PASSWORD_PATTERN } from "../../auth/password-policy";
import { USERNAME_PATTERN, USER_TYPE_CODES, type UserTypeCode } from "../../users/roles";

const trim = ({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value);

export class CreateUserDto {
  @ApiProperty({ example: "staff01" })
  @Transform(trim)
  @IsString()
  @Matches(USERNAME_PATTERN, { message: "username must start with a letter, be 5-20 characters long and contain only letters or numbers" })
  username!: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @Length(2, 100, { message: "fullName must be 2-100 characters" })
  fullName!: string;

  @ApiProperty({ enum: USER_TYPE_CODES, description: "1 super admin, 2 admin, 3 user" })
  @IsIn(USER_TYPE_CODES, { message: "userType must be 1 (super admin), 2 (admin) or 3 (user)" })
  userType!: UserTypeCode;

  @ApiProperty({ format: "password", description: "Initial password. The person must change it at first sign-in." })
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGE })
  password!: string;
}

const USERNAME_MESSAGE = "username must start with a letter, be 5-20 characters long and contain only letters or numbers";

/** The person changing their own username (any user type). */
export class ChangeUsernameDto {
  @ApiProperty({ example: "staff02" })
  @Transform(trim)
  @IsString()
  @Matches(USERNAME_PATTERN, { message: USERNAME_MESSAGE })
  username!: string;
}

export class UpdateUserDto {
  @ApiPropertyOptional({ description: "Only a super admin can change a username (for anyone)" })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(USERNAME_PATTERN, { message: USERNAME_MESSAGE })
  username?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 100, { message: "fullName must be 2-100 characters" })
  fullName?: string;

  @ApiPropertyOptional({ enum: USER_TYPE_CODES })
  @IsOptional()
  @IsIn(USER_TYPE_CODES, { message: "userType must be 1 (super admin), 2 (admin) or 3 (user)" })
  userType?: UserTypeCode;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ResetPasswordDto {
  @ApiProperty({ format: "password" })
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGE })
  password!: string;
}
