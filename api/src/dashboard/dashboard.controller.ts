import { Controller, Get, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { LimitQuery } from "./limit.query";
import { DashboardService } from "./dashboard.service";

/** Read-only numbers for the dashboard; any signed-in user. */
@ApiTags("dashboard")
@ApiBearerAuth()
@Controller("dashboard")
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get("summary")
  summary() {
    return this.dashboard.summary();
  }

  @Get("top-customers")
  topCustomers(@Query() q: LimitQuery) {
    return this.dashboard.topCustomers(q.limit ?? 5);
  }

  @Get("activity")
  activity(@Query() q: LimitQuery) {
    return this.dashboard.activity(q.limit ?? 10);
  }
}
