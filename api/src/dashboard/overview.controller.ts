import { Controller, Get } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { OverviewService } from "./overview.service";

/** One endpoint per module Overview tab. Kept under /dashboard so they cannot clash with `/customers/:id`. */
@ApiTags("dashboard")
@ApiBearerAuth()
@Controller("dashboard/overview")
export class OverviewController {
  constructor(private readonly overview: OverviewService) {}

  @Get("customers")
  @ApiOperation({ summary: "Customers overview: totals, top states, newest" })
  customers() {
    return this.overview.customersOverview();
  }

  @Get("products")
  @ApiOperation({ summary: "Products overview: totals, stock attention, units, newest" })
  products() {
    return this.overview.productsOverview();
  }

  @Get("invoices")
  @ApiOperation({ summary: "Invoices overview: this financial year and month, supply split, latest" })
  invoices() {
    return this.overview.invoicesOverview();
  }
}
