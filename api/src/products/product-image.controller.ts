import { Body, Controller, Delete, Get, Headers, HttpCode, Param, Post, Put, Res, StreamableFile, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnsupportedMediaTypeResponse,
} from "@nestjs/swagger";
import type { Response } from "express";
import type { AuthUser } from "../auth/auth-user";
import { CurrentUser } from "../auth/decorators";
import { ParseObjectIdPipe } from "../common/parse-object-id.pipe";
import { RequestId } from "../common/request-id.middleware";
import { ReorderImagesDto } from "./dto/reorder-images.dto";
import { type ImageFile, ProductImageService } from "./product-image.service";

/** Sends image bytes with caching headers; 304 when the browser already has this version. */
function send(image: ImageFile, ifNoneMatch: string | undefined, res: Response) {
  const etag = `"${image.sha256}"`;
  res.set({
    "Content-Type": image.mime,
    "Cache-Control": "private, no-cache", // may be kept by this browser, but must be re-checked each time
    "X-Content-Type-Options": "nosniff",
    ETag: etag,
  });
  if (ifNoneMatch === etag) {
    image.stream.destroy();
    res.status(304);
    return undefined;
  }
  res.set("Content-Length", String(image.size));
  return new StreamableFile(image.stream);
}

/** Images are only reachable here, behind sign-in; nothing serves the upload folder directly. */
@ApiTags("products")
@ApiBearerAuth()
@Controller("products/:id")
export class ProductImageController {
  constructor(private readonly images: ProductImageService) {}

  @Get("images")
  @ApiOkResponse({ description: "The product's images in order (first = cover): [{ id, mime, size, sortOrder }]." })
  @ApiNotFoundResponse({ description: "Unknown product." })
  list(@Param("id", ParseObjectIdPipe) id: string) {
    return this.images.list(id);
  }

  @Post("images")
  @UseInterceptors(FileInterceptor("file"))
  @ApiConsumes("multipart/form-data")
  @ApiBody({ schema: { type: "object", properties: { file: { type: "string", format: "binary" } }, required: ["file"] } })
  @ApiOkResponse({ description: "The product's images, with the new one last." })
  @ApiConflictResponse({ description: "PRODUCT_IMAGE_LIMIT: the product already has the most images allowed." })
  @ApiUnsupportedMediaTypeResponse({ description: "Not a JPEG, PNG or WebP image (decided by content)." })
  @ApiPayloadTooLargeResponse({ description: "Larger than MAX_UPLOAD_MB." })
  add(
    @Param("id", ParseObjectIdPipe) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
    @RequestId() requestId: string,
  ) {
    return this.images.add(id, file, { id: user.id, requestId });
  }

  @Put("images/order")
  @ApiOkResponse({ description: "The product's images in the new order." })
  reorder(@Param("id", ParseObjectIdPipe) id: string, @Body() dto: ReorderImagesDto, @CurrentUser() user: AuthUser, @RequestId() requestId: string) {
    return this.images.reorder(id, dto.ids, { id: user.id, requestId });
  }

  @Get("images/:imageId")
  @ApiOkResponse({ description: "The image bytes." })
  @ApiNotFoundResponse({ description: "Unknown product or image." })
  async get(
    @Param("id", ParseObjectIdPipe) id: string,
    @Param("imageId", ParseObjectIdPipe) imageId: string,
    @Headers("if-none-match") ifNoneMatch: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    return send(await this.images.read(id, imageId), ifNoneMatch, res);
  }

  @Delete("images/:imageId")
  @HttpCode(204)
  @ApiNoContentResponse({ description: "Image removed from the product." })
  @ApiNotFoundResponse({ description: "Unknown product or image." })
  async remove(
    @Param("id", ParseObjectIdPipe) id: string,
    @Param("imageId", ParseObjectIdPipe) imageId: string,
    @CurrentUser() user: AuthUser,
    @RequestId() requestId: string,
  ): Promise<void> {
    await this.images.remove(id, imageId, { id: user.id, requestId });
  }

  /** The first image, for places that show one picture per product. */
  @Get("image")
  @ApiOkResponse({ description: "The cover image bytes." })
  @ApiNotFoundResponse({ description: "Unknown product, or the product has no image." })
  async cover(
    @Param("id", ParseObjectIdPipe) id: string,
    @Headers("if-none-match") ifNoneMatch: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    return send(await this.images.readCover(id), ifNoneMatch, res);
  }
}
