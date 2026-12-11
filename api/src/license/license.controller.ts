import { Controller, Get } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { type LicenseInfo, LicenseService } from "./license.service";

@ApiTags("settings")
@ApiBearerAuth()
@Controller("settings/license")
export class LicenseController {
  constructor(private readonly license: LicenseService) {}

  @Get()
  @ApiOperation({ summary: "License dates and status (read-only, any signed-in user)" })
  info(): LicenseInfo {
    return this.license.info();
  }
}
