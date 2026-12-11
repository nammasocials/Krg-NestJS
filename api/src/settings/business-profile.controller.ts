import { Body, Controller, Delete, Get, Headers, HttpCode, Put, Res, StreamableFile, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import type { AuthUser } from "../auth/auth-user";
import { CurrentUser, Roles } from "../auth/decorators";
import { RequestId } from "../common/request-id.middleware";
import { BusinessLogoService } from "./business-logo.service";
import { BusinessProfileService } from "./business-profile.service";
import { SaveBusinessProfileDto } from "./dto/save-business-profile.dto";

@ApiTags("settings")
@ApiBearerAuth()
@Controller("settings/business-profile")
export class BusinessProfileController {
  constructor(
    private readonly profiles: BusinessProfileService,
    private readonly logos: BusinessLogoService,
  ) {}

  @Get()
  @ApiOkResponse({ description: "The business profile, or 404 BUSINESS_PROFILE_MISSING." })
  async get() {
    return (await this.profiles.get()).toJSON();
  }

  @Roles("SUPER_ADMIN", "ADMIN")
  @Put()
  @ApiOkResponse({ description: "The saved profile (created the first time)." })
  async save(@Body() dto: SaveBusinessProfileDto, @CurrentUser() user: AuthUser, @RequestId() requestId: string) {
    return (await this.profiles.save(dto, { id: user.id, requestId })).toJSON();
  }

  @Roles("SUPER_ADMIN", "ADMIN")
  @Put("logo")
  @UseInterceptors(FileInterceptor("file"))
  @ApiConsumes("multipart/form-data")
  @ApiBody({ schema: { type: "object", properties: { file: { type: "string", format: "binary" } }, required: ["file"] } })
  putLogo(@UploadedFile() file: Express.Multer.File | undefined, @CurrentUser() user: AuthUser, @RequestId() requestId: string) {
    return this.logos.put(file, { id: user.id, requestId });
  }

  @Get("logo")
  async getLogo(@Headers("if-none-match") ifNoneMatch: string | undefined, @Res({ passthrough: true }) res: Response) {
    const logo = await this.logos.read();
    const etag = `"${logo.sha256}"`;
    res.set({
      "Content-Type": logo.mime,
      "Cache-Control": "private, no-cache",
      "X-Content-Type-Options": "nosniff",
      ETag: etag,
    });
    if (ifNoneMatch === etag) {
      logo.stream.destroy();
      res.status(304);
      return undefined;
    }
    res.set("Content-Length", String(logo.size));
    return new StreamableFile(logo.stream);
  }

  @Roles("SUPER_ADMIN", "ADMIN")
  @Delete("logo")
  @HttpCode(204)
  async removeLogo(@CurrentUser() user: AuthUser, @RequestId() requestId: string): Promise<void> {
    await this.logos.remove({ id: user.id, requestId });
  }
}
