import { Body, Controller, Delete, Get, Headers, HttpCode, Param, Patch, Post, Put, Query, Res, StreamableFile, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiBody, ApiConflictResponse, ApiConsumes, ApiCreatedResponse, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import type { AuthUser } from "../auth/auth-user";
import { CurrentUser, Roles } from "../auth/decorators";
import { ParseObjectIdPipe } from "../common/parse-object-id.pipe";
import { RequestId } from "../common/request-id.middleware";
import { CancelInvoiceDto } from "./dto/cancel-invoice.dto";
import { CreateInvoiceDto } from "./dto/create-invoice.dto";
import { UpdateInvoiceDto } from "./dto/update-invoice.dto";
import { ListInvoicesQuery } from "./dto/list-invoices.query";
import { InvoicePdfService } from "./invoice-pdf.service";
import { EwayBillService } from "./eway-bill.service";
import { InvoicesService } from "./invoices.service";

/** Any signed-in user (ADMIN or SUPER_ADMIN) may issue, view and cancel invoices. */
@ApiTags("invoices")
@ApiBearerAuth()
@Controller("invoices")
export class InvoicesController {
  constructor(
    private readonly invoices: InvoicesService,
    private readonly eway: EwayBillService,
    private readonly pdf: InvoicePdfService,
  ) {}

  @Post()
  @ApiCreatedResponse({ description: "The issued invoice, with its generated number." })
  @ApiConflictResponse({ description: "INSUFFICIENT_STOCK (names the product) or BUSINESS_PROFILE_MISSING; nothing is saved." })
  async create(@Body() dto: CreateInvoiceDto, @CurrentUser() user: AuthUser, @RequestId() requestId: string) {
    return (await this.invoices.create(dto, { id: user.id, requestId })).toJSON();
  }

  @Get()
  @ApiOkResponse({ description: "A page of invoices: { items, page, pageSize, total, totalPages }." })
  list(@Query() query: ListInvoicesQuery) {
    return this.invoices.list(query);
  }

  @Get(":id")
  async get(@Param("id", ParseObjectIdPipe) id: string) {
    return (await this.invoices.get(id)).toJSON();
  }

  @Get(":id/pdf")
  @ApiOkResponse({ description: "The invoice as a PDF file (attachment)." })
  async getPdf(@Param("id", ParseObjectIdPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const { buffer, fileName } = await this.pdf.render(id);
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Content-Length": String(buffer.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    return new StreamableFile(buffer);
  }

  @Patch(":id")
  @ApiConflictResponse({ description: "INVOICE_CANCELLED." })
  async update(
    @Param("id", ParseObjectIdPipe) id: string,
    @Body() dto: UpdateInvoiceDto,
    @CurrentUser() user: AuthUser,
    @RequestId() requestId: string,
  ) {
    return (await this.invoices.update(id, dto, { id: user.id, requestId })).toJSON();
  }

  @Roles("SUPER_ADMIN", "ADMIN")
  @Post(":id/cancel")
  @HttpCode(200)
  @ApiConflictResponse({ description: "INVOICE_ALREADY_CANCELLED." })
  async cancel(
    @Param("id", ParseObjectIdPipe) id: string,
    @Body() dto: CancelInvoiceDto,
    @CurrentUser() user: AuthUser,
    @RequestId() requestId: string,
  ) {
    return (await this.invoices.cancel(id, dto, { id: user.id, requestId })).toJSON();
  }

  @Put(":id/eway-bill")
  @UseInterceptors(FileInterceptor("file"))
  @ApiConsumes("multipart/form-data")
  @ApiBody({ schema: { type: "object", properties: { file: { type: "string", format: "binary" } }, required: ["file"] } })
  putEwayBill(
    @Param("id", ParseObjectIdPipe) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
    @RequestId() requestId: string,
  ) {
    return this.eway.put(id, file, { id: user.id, requestId });
  }

  @Get(":id/eway-bill")
  async getEwayBill(
    @Param("id", ParseObjectIdPipe) id: string,
    @Headers("if-none-match") ifNoneMatch: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.eway.read(id);
    const etag = `"${file.sha256}"`;
    res.set({
      "Content-Type": file.mime,
      "Cache-Control": "private, no-cache",
      "X-Content-Type-Options": "nosniff",
      ETag: etag,
    });
    if (ifNoneMatch === etag) {
      file.stream.destroy();
      res.status(304);
      return undefined;
    }
    res.set("Content-Length", String(file.size));
    return new StreamableFile(file.stream);
  }

  @Roles("SUPER_ADMIN", "ADMIN")
  @Delete(":id/eway-bill")
  @HttpCode(204)
  async removeEwayBill(@Param("id", ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser, @RequestId() requestId: string): Promise<void> {
    await this.eway.remove(id, { id: user.id, requestId });
  }
}
