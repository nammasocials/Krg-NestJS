import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { Customer, CustomerSchema } from "../customers/customer.schema";
import { FilesModule } from "../files/files.module";
import { Invoice, InvoiceCounter, InvoiceCounterSchema, InvoiceSchema } from "../invoices/invoice.schema";
import { Product, ProductSchema } from "../products/product.schema";
import { StockMovement, StockMovementSchema } from "../stock/stock-movement.schema";
import { User, UserSchema } from "../users/user.schema";
import { ImportService } from "./import.service";

@Module({
  imports: [
    FilesModule,
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Customer.name, schema: CustomerSchema },
      { name: Product.name, schema: ProductSchema },
      { name: StockMovement.name, schema: StockMovementSchema },
      { name: Invoice.name, schema: InvoiceSchema },
      { name: InvoiceCounter.name, schema: InvoiceCounterSchema },
    ]),
  ],
  providers: [ImportService],
  exports: [ImportService],
})
export class EtlModule {}
