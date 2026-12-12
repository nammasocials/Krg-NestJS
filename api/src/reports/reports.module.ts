import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { InvoicesModule } from "../invoices/invoices.module";
import { SettingsModule } from "../settings/settings.module";
import { UsersModule } from "../users/users.module";
import { ReportPdfService } from "./report-pdf.service";
import { ReportXlsxService } from "./report-xlsx.service";
import { ReportsController } from "./reports.controller";
import { ReportsService } from "./reports.service";

/** The Invoice, Customer and Product models come from InvoicesModule, which exports them. */
@Module({
  imports: [AuditModule, InvoicesModule, SettingsModule, UsersModule],
  controllers: [ReportsController],
  providers: [ReportsService, ReportPdfService, ReportXlsxService],
})
export class ReportsModule {}
