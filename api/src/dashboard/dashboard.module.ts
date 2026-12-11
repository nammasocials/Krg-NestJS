import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { AuditModule } from "../audit/audit.module";
import { Customer, CustomerSchema } from "../customers/customer.schema";
import { Invoice, InvoiceSchema } from "../invoices/invoice.schema";
import { Product, ProductSchema } from "../products/product.schema";
import { User, UserSchema } from "../users/user.schema";
import { DashboardController } from "./dashboard.controller";
import { OverviewController } from "./overview.controller";
import { OverviewService } from "./overview.service";
import { DashboardService } from "./dashboard.service";

@Module({
  imports: [
    AuditModule,
    MongooseModule.forFeature([
      { name: Customer.name, schema: CustomerSchema },
      { name: Product.name, schema: ProductSchema },
      { name: Invoice.name, schema: InvoiceSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  controllers: [DashboardController, OverviewController],
  providers: [DashboardService, OverviewService],
})
export class DashboardModule {}
