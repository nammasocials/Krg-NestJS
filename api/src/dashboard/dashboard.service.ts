import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { type Model, Types } from "mongoose";
import { AuditLog } from "../audit/audit-log.schema";
import { Customer } from "../customers/customer.schema";
import { financialYearOf, financialYearStart, dateToStored, todayIst } from "../invoices/fy";
import { Invoice } from "../invoices/invoice.schema";
import { Product } from "../products/product.schema";
import { User } from "../users/user.schema";
import { describe, labelOf, type ActivityRow } from "./activity";

/** A product with this many pieces or fewer is "low on stock" (pieces, as stock is always kept). */
export const LOW_STOCK_THRESHOLD = 10;

export interface DashboardSummary {
  financialYear: string;
  customers: number;
  products: { total: number; active: number; lowStock: number; outOfStock: number };
  invoices: { issued: number; cancelled: number; issuedToday: number; revenue: number };
}

export interface TopCustomer {
  customerId: string;
  name: string;
  invoices: number;
  total: number;
}

export interface ActivityItem {
  id: string;
  at: Date;
  description: string;
  redirectUrl?: string;
  actor?: string;
}

@Injectable()
export class DashboardService {
  constructor(
    @InjectModel(Customer.name) private readonly customers: Model<Customer>,
    @InjectModel(Product.name) private readonly products: Model<Product>,
    @InjectModel(Invoice.name) private readonly invoices: Model<Invoice>,
    @InjectModel(AuditLog.name) private readonly logs: Model<AuditLog>,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  /** Invoices are counted for the current financial year (April to March, India). */
  async summary(): Promise<DashboardSummary> {
    const today = todayIst();
    const since = dateToStored(financialYearStart(today));
    const live = { isDeleted: false };

    const [customers, total, active, lowStock, outOfStock, byStatus, issuedToday] = await Promise.all([
      this.customers.countDocuments(live),
      this.products.countDocuments(live),
      this.products.countDocuments({ ...live, isActive: true }),
      this.products.countDocuments({ ...live, isActive: true, "stock.qtyOnHand": { $gt: 0, $lte: LOW_STOCK_THRESHOLD } }),
      this.products.countDocuments({ ...live, isActive: true, "stock.qtyOnHand": 0 }),
      this.invoices.aggregate<{ _id: string; count: number; revenue: number }>([
        { $match: { invoiceDate: { $gte: since } } },
        { $group: { _id: "$status", count: { $sum: 1 }, revenue: { $sum: "$totals.grandTotal" } } },
      ]),
      this.invoices.countDocuments({ status: "ISSUED", invoiceDate: dateToStored(today) }),
    ]);

    const issued = byStatus.find((s) => s._id === "ISSUED");
    return {
      financialYear: financialYearOf(today),
      customers,
      products: { total, active, lowStock, outOfStock },
      invoices: {
        issued: issued?.count ?? 0,
        cancelled: byStatus.find((s) => s._id === "CANCELLED")?.count ?? 0,
        issuedToday,
        revenue: issued?.revenue ?? 0,
      },
    };
  }

  /** Customers by invoiced amount this financial year; cancelled invoices do not count. */
  async topCustomers(limit: number): Promise<TopCustomer[]> {
    const since = dateToStored(financialYearStart(todayIst()));
    const rows = await this.invoices.aggregate<{ _id: Types.ObjectId; name: string; invoices: number; total: number }>([
      { $match: { status: "ISSUED", invoiceDate: { $gte: since } } },
      { $sort: { invoiceDate: 1, _id: 1 } },
      {
        $group: {
          _id: "$customerId",
          name: { $last: "$customer.name" },
          invoices: { $sum: 1 },
          total: { $sum: "$totals.grandTotal" },
        },
      },
      { $sort: { total: -1, _id: 1 } },
      { $limit: limit },
    ]);
    return rows.map((r) => ({ customerId: String(r._id), name: r.name, invoices: r.invoices, total: r.total }));
  }

  /** The newest changes, written as sentences. Built from the audit trail, so it can never disagree with it. */
  async activity(limit: number): Promise<ActivityItem[]> {
    const rows = await this.logs.find({}).sort({ createdAt: -1, _id: -1 }).limit(limit).lean();

    // Stock entries record no name: look those up (and the people) in one go.
    const needName = rows.filter((r) => !labelOf(r as unknown as ActivityRow) && r.entity.toLowerCase() === "product" && Types.ObjectId.isValid(r.entityId));
    const [productNames, actors] = await Promise.all([
      needName.length
        ? this.products.find({ _id: { $in: needName.map((r) => r.entityId) } }, { name: 1 }).lean()
        : Promise.resolve([]),
      this.users.find({ _id: { $in: [...new Set(rows.map((r) => r.actorId).filter(Boolean))] } }, { fullName: 1 }).lean(),
    ]);
    const nameOf = new Map(productNames.map((p) => [String(p._id), p.name]));
    const actorOf = new Map(actors.map((u) => [String(u._id), u.fullName]));

    return rows.map((r) => {
      const d = describe(r as unknown as ActivityRow, nameOf.get(r.entityId));
      return {
        id: String(r._id),
        at: (r as unknown as { createdAt: Date }).createdAt,
        description: d.description,
        ...(d.redirectUrl ? { redirectUrl: d.redirectUrl } : {}),
        ...(r.actorId && actorOf.get(String(r.actorId)) ? { actor: actorOf.get(String(r.actorId)) } : {}),
      };
    });
  }
}
