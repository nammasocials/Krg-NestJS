import { Body, Controller, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { AuthUser } from "../auth/auth-user";
import { CurrentUser, Roles } from "../auth/decorators";
import { RequestId } from "../common/request-id.middleware";
import { ChangeUsernameDto, CreateUserDto, ResetPasswordDto, UpdateUserDto } from "./dto/user.dto";
import { UserAdminService } from "./user-admin.service";

@ApiTags("users")
@ApiBearerAuth()
@Controller("users")
export class UserAdminController {
  constructor(private readonly service: UserAdminService) {}

  @Get()
  @ApiOperation({ summary: "All users (any signed-in user may view the list)" })
  list() {
    return this.service.list();
  }

  @Post()
  @Roles("SUPER_ADMIN", "ADMIN")
  @ApiOperation({ summary: "Add a user; admins can add admins and users, super admins can add any type" })
  create(@Body() dto: CreateUserDto, @CurrentUser() user: AuthUser, @RequestId() requestId: string) {
    return this.service.create(dto, { ...user, requestId });
  }

  // Declared before ":id" so "me" is not read as an id.
  @Patch("me/username")
  @ApiOperation({ summary: "Change your own username (every user type may)" })
  changeOwnUsername(@Body() dto: ChangeUsernameDto, @CurrentUser() user: AuthUser, @RequestId() requestId: string) {
    return this.service.changeOwnUsername(dto.username, { ...user, requestId });
  }

  @Patch(":id")
  @Roles("SUPER_ADMIN", "ADMIN")
  @ApiOperation({ summary: "Change name, type or active flag; a super admin can also change the username" })
  update(@Param("id") id: string, @Body() dto: UpdateUserDto, @CurrentUser() user: AuthUser, @RequestId() requestId: string) {
    return this.service.update(id, dto, { ...user, requestId });
  }

  @Post(":id/reset-password")
  @HttpCode(200)
  @Roles("SUPER_ADMIN", "ADMIN")
  @ApiOperation({ summary: "Set a temporary password; the person must change it at next sign-in" })
  reset(@Param("id") id: string, @Body() dto: ResetPasswordDto, @CurrentUser() user: AuthUser, @RequestId() requestId: string) {
    return this.service.resetPassword(id, dto.password, { ...user, requestId });
  }
}
