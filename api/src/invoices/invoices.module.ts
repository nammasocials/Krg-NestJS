import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { AuditModule } from "../audit/audit.module";
import { Customer, CustomerSchema } from "../customers/customer.schema";
import { FilesModule } from "../files/files.module";
import { Product, ProductSchema } from "../products/product.schema";
import { SettingsModule } from "../settings/settings.module";
import { StockModule } from "../stock/stock.module";
import { InvoicePdfService } from "./invoice-pdf.service";
import { EwayBillService } from "./eway-bill.service";
import { Invoice, InvoiceCounter, InvoiceCounterSchema, InvoiceSchema } from "./invoice.schema";
import { InvoicesController } from "./invoices.controller";
import { InvoicesService } from "./invoices.service";

@Module({
  imports: [
    AuditModule,
    FilesModule,
    SettingsModule,
    StockModule,
    MongooseModule.forFeature([
      { name: Invoice.name, schema: InvoiceSchema },
      { name: InvoiceCounter.name, schema: InvoiceCounterSchema },
      { name: Customer.name, schema: CustomerSchema },
      { name: Product.name, schema: ProductSchema },
    ]),
  ],
  controllers: [InvoicesController],
  providers: [InvoicesService, EwayBillService, InvoicePdfService],
  exports: [MongooseModule, InvoicesService],
})
export class InvoicesModule {}
