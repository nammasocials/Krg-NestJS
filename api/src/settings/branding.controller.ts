import { Controller, Get, Headers, Res, StreamableFile } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import type { Model } from "mongoose";
import { Public } from "../auth/decorators";
import { DEFAULT_SET_NAME, DEFAULT_SET_SIZE } from "../products/units";
import { BusinessLogoService } from "./business-logo.service";
import { BUSINESS_PROFILE_ID, BusinessProfile } from "./business-profile.schema";

export interface Branding {
  /** The business name, shown with the app name; null until the business details are saved. */
  tenantName: string | null;
  hasLogo: boolean;
  /** Changes when the logo does: used to bust the browser cache. */
  logoVersion: string | null;
  /** What a set of items is called and how many pieces it holds (products page). */
  setName: string;
  setSize: number;
}

/** What the login page and the loading screen need before anyone has signed in. Nothing private is here. */
@ApiTags("branding")
@Public()
@Controller("branding")
export class BrandingController {
  constructor(
    @InjectModel(BusinessProfile.name) private readonly profiles: Model<BusinessProfile>,
    private readonly logos: BusinessLogoService,
  ) {}

  @Get()
  @ApiOperation({ summary: "Tenant name and whether a logo is set (public)" })
  async get(): Promise<Branding> {
    const profile = await this.profiles.findById(BUSINESS_PROFILE_ID, { name: 1, logo: 1, updatedAt: 1, setName: 1, setSize: 1 }).lean<{ name: string; logo?: { fileId: unknown }; updatedAt?: Date; setName?: string; setSize?: number }>();
    return {
      tenantName: profile?.name ?? null,
      hasLogo: !!profile?.logo,
      logoVersion: profile?.logo ? String(profile.logo.fileId) : null,
      setName: profile?.setName ?? DEFAULT_SET_NAME,
      setSize: profile?.setSize ?? DEFAULT_SET_SIZE,
    };
  }

  @Get("logo")
  @ApiOperation({ summary: "The logo image (public); 404 when none is set" })
  async logo(@Headers("if-none-match") ifNoneMatch: string | undefined, @Res({ passthrough: true }) res: Response) {
    const logo = await this.logos.read();
    const etag = `"${logo.sha256}"`;
    res.set({ "Content-Type": logo.mime, "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff", ETag: etag });
    if (ifNoneMatch === etag) {
      logo.stream.destroy();
      res.status(304);
      return undefined;
    }
    res.set("Content-Length", String(logo.size));
    return new StreamableFile(logo.stream);
  }
}
