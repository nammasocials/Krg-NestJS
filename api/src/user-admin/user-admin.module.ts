import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";
import { UsersModule } from "../users/users.module";
import { UserAdminController } from "./user-admin.controller";
import { UserAdminService } from "./user-admin.service";

@Module({
  imports: [AuditModule, AuthModule, UsersModule],
  controllers: [UserAdminController],
  providers: [UserAdminService],
})
export class UserAdminModule {}
