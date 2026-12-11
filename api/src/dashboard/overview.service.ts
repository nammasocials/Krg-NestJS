import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import type { Model } from "mongoose";
import { Customer } from "../customers/customer.schema";
import { dateToStored, financialYearOf, financialYearStart, todayIst } from "../invoices/fy";
import { Invoice } from "../invoices/invoice.schema";
import { Product } from "../products/product.schema";
import { LOW_STOCK_THRESHOLD } from "./dashboard.service";

export interface CustomersOverview {
  total: number;
  addedThisMonth: number;
  withLogo: number;
  topStates: { stateCode: string; count: number }[];
  recent: { id: string; name: string; city: string; createdAt: Date }[];
}

export interface ProductsOverview {
  total: number;
  active: number;
  inactive: number;
  outOfStock: number;
  lowStock: number;
  lowStockThreshold: number;
  byUnit: { unit: string; count: number }[];
  lowStockItems: { id: string; name: string; unit: string; qtyOnHand: number }[];
  recent: { id: string; name: string; createdAt: Date }[];
}

export interface InvoicesOverview {
  financialYear: string;
  issued: number;
  cancelled: number;
  revenue: number;
  average: number;
  thisMonth: { count: number; revenue: number };
  supply: { intra: number; inter: number };
  recent: { id: string; invoiceNo: string; customerName: string; grandTotal: number; status: string; invoiceDate: Date }[];
}

const live = { isDeleted: false };
const monthStart = () => new Date(`${todayIst().slice(0, 7)}-01T00:00:00.000Z`);

/** Figures for the Overview tab of each module (customers, products, invoices). */
@Injectable()
export class OverviewService {
  constructor(
    @InjectModel(Customer.name) private readonly customers: Model<Customer>,
    @InjectModel(Product.name) private readonly products: Model<Product>,
    @InjectModel(Invoice.name) private readonly invoices: Model<Invoice>,
  ) {}

  async customersOverview(): Promise<CustomersOverview> {
    const [total, addedThisMonth, withLogo, states, recent] = await Promise.all([
      this.customers.countDocuments(live),
      this.customers.countDocuments({ ...live, createdAt: { $gte: monthStart() } }),
      this.customers.countDocuments({ ...live, logo: { $exists: true } }),
      this.customers.aggregate<{ _id: string; count: number }>([
        { $match: live },
        { $group: { _id: "$stateCode", count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
        { $limit: 5 },
      ]),
      this.customers.find(live, { name: 1, "address.city": 1, createdAt: 1 })
.sort({ createdAt: -1, _id: -1 }).limit(5).lean<{ _id: unknown; name: string; address: { city: string }; createdAt: Date }[]>(),
    ]);
    return {
      total,
      addedThisMonth,
      withLogo,
      topStates: states.map((s) => ({ stateCode: s._id, count: s.count })),
      recent: recent.map((c) => ({ id: String(c._id), name: c.name, city: c.address.city, createdAt: (c as unknown as { createdAt: Date }).createdAt })),
    };
  }

  async productsOverview(): Promise<ProductsOverview> {
    const [total, active, outOfStock, lowStock, units, lowItems, recent] = await Promise.all([
      this.products.countDocuments(live),
      this.products.countDocuments({ ...live, isActive: true }),
      this.products.countDocuments({ ...live, isActive: true, "stock.qtyOnHand": 0 }),
      this.products.countDocuments({ ...live, isActive: true, "stock.qtyOnHand": { $gt: 0, $lte: LOW_STOCK_THRESHOLD } }),
      this.products.aggregate<{ _id: string; count: number }>([
        { $match: live },
        { $group: { _id: "$unit", count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
      ]),
      this.products
        .find({ ...live, isActive: true, "stock.qtyOnHand": { $lte: LOW_STOCK_THRESHOLD } }, { name: 1, unit: 1, "stock.qtyOnHand": 1 })
        .sort({ "stock.qtyOnHand": 1, name: 1 })
        .limit(5)
        .lean<{ _id: unknown; name: string; unit: string; stock?: { qtyOnHand: number } }[]>(),
      this.products.find(live, { name: 1, createdAt: 1 }).sort({ createdAt: -1, _id: -1 }).limit(5).lean(),
    ]);
    return {
      total,
      active,
      inactive: total - active,
      outOfStock,
      lowStock,
      lowStockThreshold: LOW_STOCK_THRESHOLD,
      byUnit: units.map((u) => ({ unit: u._id, count: u.count })),
      lowStockItems: lowItems.map((p) => ({ id: String(p._id), name: p.name, unit: p.unit, qtyOnHand: p.stock?.qtyOnHand ?? 0 })),
      recent: recent.map((p) => ({ id: String(p._id), name: p.name, createdAt: (p as unknown as { createdAt: Date }).createdAt })),
    };
  }

  async invoicesOverview(): Promise<InvoicesOverview> {
    const today = todayIst();
    const since = dateToStored(financialYearStart(today));
    const [byStatus, month, supply, recent] = await Promise.all([
      this.invoices.aggregate<{ _id: string; count: number; revenue: number }>([
        { $match: { invoiceDate: { $gte: since } } },
        { $group: { _id: "$status", count: { $sum: 1 }, revenue: { $sum: "$totals.grandTotal" } } },
      ]),
      this.invoices.aggregate<{ count: number; revenue: number }>([
        { $match: { status: "ISSUED", invoiceDate: { $gte: monthStart() } } },
        { $group: { _id: null, count: { $sum: 1 }, revenue: { $sum: "$totals.grandTotal" } } },
      ]),
      this.invoices.aggregate<{ _id: string; count: number }>([
        { $match: { status: "ISSUED", invoiceDate: { $gte: since } } },
        { $group: { _id: "$supplyType", count: { $sum: 1 } } },
      ]),
      this.invoices.find({}, { invoiceNo: 1, "customer.name": 1, "totals.grandTotal": 1, status: 1, invoiceDate: 1 }).sort({ invoiceDate: -1, _id: -1 }).limit(5).lean<{ _id: unknown; invoiceNo: string; customer: { name: string }; totals: { grandTotal: number }; status: string; invoiceDate: Date }[]>(),
    ]);
    const issued = byStatus.find((s) => s._id === "ISSUED");
    const revenue = issued?.revenue ?? 0;
    const count = issued?.count ?? 0;
    return {
      financialYear: financialYearOf(today),
      issued: count,
      cancelled: byStatus.find((s) => s._id === "CANCELLED")?.count ?? 0,
      revenue,
      average: count ? Math.round(revenue / count) : 0,
      thisMonth: { count: month[0]?.count ?? 0, revenue: month[0]?.revenue ?? 0 },
      supply: { intra: supply.find((s) => s._id === "INTRA")?.count ?? 0, inter: supply.find((s) => s._id === "INTER")?.count ?? 0 },
      recent: recent.map((i) => ({
        id: String(i._id),
        invoiceNo: i.invoiceNo,
        customerName: i.customer.name,
        grandTotal: i.totals.grandTotal,
        status: i.status,
        invoiceDate: i.invoiceDate,
      })),
    };
  }
}
