import { ApiProperty } from "@nestjs/swagger";
import { IsNotEmpty, IsString, Matches, MaxLength } from "class-validator";
import { PASSWORD_MESSAGE, PASSWORD_PATTERN } from "../password-policy";

export class ChangePasswordDto {
  @ApiProperty({ format: "password" })
  @IsString()
  @IsNotEmpty({ message: "currentPassword should not be empty" })
  @MaxLength(128)
  currentPassword!: string;

  @ApiProperty({ format: "password" })
  @IsString()
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGE.replace("password", "newPassword") })
  newPassword!: string;
}
