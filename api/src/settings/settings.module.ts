import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { AuditModule } from "../audit/audit.module";
import { FilesModule } from "../files/files.module";
import { BrandingController } from "./branding.controller";
import { BusinessLogoService } from "./business-logo.service";
import { BusinessProfileController } from "./business-profile.controller";
import { BusinessProfile, BusinessProfileSchema } from "./business-profile.schema";
import { BusinessProfileService } from "./business-profile.service";

@Module({
  imports: [AuditModule, FilesModule, MongooseModule.forFeature([{ name: BusinessProfile.name, schema: BusinessProfileSchema }])],
  controllers: [BusinessProfileController, BrandingController],
  providers: [BusinessProfileService, BusinessLogoService],
  exports: [MongooseModule, BusinessProfileService, BusinessLogoService],
})
export class SettingsModule {}
