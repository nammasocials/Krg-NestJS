import { Controller, Get, Param, ParseEnumPipe, Query, Res, StreamableFile } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import type { AuthUser } from "../auth/auth-user";
import { CurrentUser, Roles } from "../auth/decorators";
import { todayIst } from "../invoices/fy";
import {
  AuditTrailQuery,
  CustomerLedgerQuery,
  SalesByCustomerQuery,
  SalesByProductQuery,
  SalesSummaryQuery,
  StockValuationQuery,
} from "./dto/report-queries";
import { safeFilePart } from "./report-periods";
import { ReportPdfService } from "./report-pdf.service";
import { ReportXlsxService } from "./report-xlsx.service";
import type { ReportFormat, ReportResult } from "./report.types";
import { AUDIT_EXPORT_LIMIT, AUDIT_SCREEN_LIMIT, ReportsService } from "./reports.service";

const FORMATS = { pdf: "pdf", xlsx: "xlsx" } as const;
const MIME: Record<ReportFormat, string> = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
const formatPipe = new ParseEnumPipe(FORMATS);

/** Each report has `GET reports/<name>` (figures for the screen) and `GET reports/<name>/pdf|xlsx` (a file to download). */
@ApiTags("reports")
@ApiBearerAuth()
@Controller("reports")
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly pdf: ReportPdfService,
    private readonly xlsx: ReportXlsxService,
  ) {}

  /** Renders the report in the wanted format and sends it as a download. */
  private async file(res: Response, report: ReportResult, format: ReportFormat, user: AuthUser): Promise<StreamableFile> {
    const ctx = { generatedAt: new Date(), generatedBy: await this.reports.userName(user.id) };
    const buffer = format === "pdf" ? await this.pdf.render(report, ctx) : await this.xlsx.render(report, ctx, await this.pdf.business());
    res.set({
      "Content-Type": MIME[format],
      "Content-Disposition": `attachment; filename="${safeFilePart(`${report.name}-${todayIst()}`)}.${format}"`,
      "Content-Length": String(buffer.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    return new StreamableFile(buffer);
  }

  @Get("sales-summary")
  @ApiOkResponse({ description: "Sales per day, week, month or year: invoices, net sales, tax and total." })
  salesSummary(@Query() q: SalesSummaryQuery) {
    return this.reports.salesSummary(q);
  }

  @Get("sales-summary/:format")
  async salesSummaryFile(@Param("format", formatPipe) format: ReportFormat, @Query() q: SalesSummaryQuery, @CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    return this.file(res, await this.reports.salesSummary(q), format, user);
  }

  @Get("sales-by-customer")
  @ApiOkResponse({ description: "Top customers: invoices, sales, average invoice and lifetime value." })
  salesByCustomer(@Query() q: SalesByCustomerQuery) {
    return this.reports.salesByCustomer(q);
  }

  @Get("sales-by-customer/:format")
  async salesByCustomerFile(@Param("format", formatPipe) format: ReportFormat, @Query() q: SalesByCustomerQuery, @CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    return this.file(res, await this.reports.salesByCustomer(q), format, user);
  }

  @Get("sales-by-product")
  @ApiOkResponse({ description: "Units and sales per product, with best and slowest sellers and unsold products." })
  salesByProduct(@Query() q: SalesByProductQuery) {
    return this.reports.salesByProduct(q);
  }

  @Get("sales-by-product/:format")
  async salesByProductFile(@Param("format", formatPipe) format: ReportFormat, @Query() q: SalesByProductQuery, @CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    return this.file(res, await this.reports.salesByProduct(q), format, user);
  }

  @Get("customer-ledger")
  @ApiOkResponse({ description: "A customer's invoices in a period with a running balance." })
  customerLedger(@Query() q: CustomerLedgerQuery) {
    return this.reports.customerLedger(q);
  }

  @Get("customer-ledger/:format")
  async customerLedgerFile(@Param("format", formatPipe) format: ReportFormat, @Query() q: CustomerLedgerQuery, @CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    return this.file(res, await this.reports.customerLedger(q), format, user);
  }

  @Get("stock-valuation")
  @ApiOkResponse({ description: "Stock on hand valued at selling price." })
  stockValuation(@Query() q: StockValuationQuery) {
    return this.reports.stockValuation(q);
  }

  @Get("stock-valuation/:format")
  async stockValuationFile(@Param("format", formatPipe) format: ReportFormat, @Query() q: StockValuationQuery, @CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    return this.file(res, await this.reports.stockValuation(q), format, user);
  }

  @Roles("SUPER_ADMIN", "ADMIN")
  @Get("audit-trail")
  @ApiOkResponse({ description: `Who changed what and when (newest ${AUDIT_SCREEN_LIMIT}). Admins only.` })
  auditTrail(@Query() q: AuditTrailQuery) {
    return this.reports.auditTrail(q, AUDIT_SCREEN_LIMIT);
  }

  @Roles("SUPER_ADMIN", "ADMIN")
  @Get("audit-trail/:format")
  async auditTrailFile(@Param("format", formatPipe) format: ReportFormat, @Query() q: AuditTrailQuery, @CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    return this.file(res, await this.reports.auditTrail(q, AUDIT_EXPORT_LIMIT), format, user);
  }
}
