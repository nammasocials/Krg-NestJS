import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectConnection, InjectModel } from "@nestjs/mongoose";
import { type ClientSession, type Connection, type Model, type QueryFilter, Types } from "mongoose";
import { AuditService } from "../audit/audit.service";
import { Customer } from "../customers/customer.schema";
import type { Actor } from "../customers/customers.service";
import { Product } from "../products/product.schema";
import { UNITS, type UnitCode } from "../products/units";
import { BusinessProfileService } from "../settings/business-profile.service";
import { StockService } from "../stock/stock.service";
import type { CancelInvoiceDto } from "./dto/cancel-invoice.dto";
import type { CreateInvoiceDto } from "./dto/create-invoice.dto";
import type { InvoiceSort, ListInvoicesQuery } from "./dto/list-invoices.query";
import { dateToStored, financialYearOf, financialYearStart, isRealDate, todayIst } from "./fy";
import { Invoice, InvoiceCounter, type InvoiceDocument } from "./invoice.schema";
import type { UpdateInvoiceDto } from "./dto/update-invoice.dto";
import { renderNumberTemplate } from "./number-template";
import { calculateTax, TaxOverflowError } from "./tax-calculator";

export const BUSINESS_PROFILE_MISSING = "BUSINESS_PROFILE_MISSING";
export const INVOICE_ALREADY_CANCELLED = "INVOICE_ALREADY_CANCELLED";
const ENTITY = "invoice";

export interface InvoiceListItem {
  id: string;
  invoiceNo: string;
  invoiceDate: Date;
  status: string;
  supplyType: string;
  customerId: string;
  customerName: string;
  itemCount: number;
  grandTotal: number;
  hasEwayBill: boolean;
}

export interface InvoicePage {
  items: InvoiceListItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function sortSpec(sort: InvoiceSort): Record<string, 1 | -1> {
  const dir = sort.startsWith("-") ? -1 : 1;
  const field = sort.replace("-", "") === "grandTotal" ? "totals.grandTotal" : "invoiceDate";
  return { [field]: dir, _id: dir };
}

const invalid = (message: string) => new BadRequestException([message]);

@Injectable()
export class InvoicesService {
  constructor(
    @InjectModel(Invoice.name) private readonly invoices: Model<Invoice>,
    @InjectModel(InvoiceCounter.name) private readonly counters: Model<InvoiceCounter>,
    @InjectModel(Customer.name) private readonly customers: Model<Customer>,
    @InjectModel(Product.name) private readonly products: Model<Product>,
    @InjectConnection() private readonly connection: Connection,
    private readonly profiles: BusinessProfileService,
    private readonly stock: StockService,
    private readonly audit: AuditService,
  ) {}

  /** One transaction: number, invoice, stock movements and audit row are saved together or not at all. */
  async create(dto: CreateInvoiceDto, actor: Actor): Promise<InvoiceDocument> {
    const today = todayIst();
    const date = dto.invoiceDate ?? today;
    if (!isRealDate(date)) throw invalid("invoiceDate must be a real calendar date");
    if (date > today) throw invalid("invoiceDate cannot be in the future");
    if (date < financialYearStart(today)) throw invalid("invoiceDate must be in the current financial year");

    const seen = new Map<string, number>();
    dto.items.forEach((line, i) => {
      const first = seen.get(line.productId);
      if (first !== undefined) throw invalid(`items.${i}.productId is already on line ${first + 1}; add to its quantity instead`);
      seen.set(line.productId, i);
    });

    return this.connection.transaction(async (session) => {
      const profile = await this.profiles.get(session).catch((err: unknown) => {
        if (err instanceof NotFoundException) {
          throw new ConflictException({
            code: BUSINESS_PROFILE_MISSING,
            message: "Set up the business details before issuing invoices.",
          });
        }
        throw err;
      });

      const customer = await this.customers.findOne({ _id: dto.customerId, isDeleted: false }).session(session);
      if (!customer) throw invalid("customerId customer not found");

      const found = await this.products
        .find({ _id: { $in: dto.items.map((l) => l.productId) }, isDeleted: false, isActive: true })
        .session(session);
      const byId = new Map(found.map((p) => [String(p._id), p]));
      const lines = dto.items.map((line, i) => {
        const product = byId.get(line.productId);
        if (!product) throw invalid(`items.${i}.productId product not found or not active`);
        return { line, product };
      });

      const supplyType = customer.stateCode === profile.stateCode ? "INTRA" : "INTER";
      let tax;
      try {
        tax = calculateTax(
          supplyType,
          lines.map(({ line, product }) => ({ quantity: line.quantity, unitPrice: product.unitPrice, gstRate: product.gstRate })),
        );
      } catch (err) {
        if (err instanceof TaxOverflowError) throw invalid("items amount is too large");
        throw err;
      }

      const fy = financialYearOf(date);
      const counter = await this.counters.findOneAndUpdate(
        { _id: fy },
        { $inc: { lastNo: 1 } },
        { upsert: true, returnDocument: "after", session },
      );
      const invoiceNo = renderNumberTemplate(profile.invoiceNumberTemplate, { prefix: profile.invoicePrefix, fy, date, seq: counter.lastNo });

      const by = new Types.ObjectId(actor.id);
      const [invoice] = await this.invoices.create(
        [
          {
            invoiceNo,
            invoiceDate: dateToStored(date),
            financialYear: fy,
            status: "ISSUED",
            supplyType,
            customerId: customer._id,
            customer: {
              name: customer.name,
              gstin: customer.gstin,
              stateCode: customer.stateCode,
              address: { line: customer.address.line, city: customer.address.city, pincode: customer.address.pincode },
              email: customer.email,
              phone: customer.phone,
            },
            items: lines.map(({ line, product }, i) => ({
              lineNo: i + 1,
              productId: product._id,
              name: product.name,
              hsnCode: product.hsnCode,
              unit: product.unit,
              quantity: line.quantity,
              stockQuantity: line.quantity * UNITS[product.unit as UnitCode].baseQty,
              unitPrice: product.unitPrice,
              ...tax.items[i],
            })),
            totals: tax.totals,
            createdBy: by,
            updatedBy: by,
          },
        ],
        { session },
      );

      for (const item of invoice.items) {
        await this.stock.apply(session, {
          productId: item.productId,
          delta: -item.stockQuantity,
          type: "SALE",
          invoiceId: invoice._id,
          note: invoice.invoiceNo,
          actorId: actor.id,
        });
      }

      await this.audit.record(
        { entity: ENTITY, entityId: invoice.id, action: "CREATE", after: invoice.toJSON(), actorId: actor.id, requestId: actor.requestId },
        session,
      );
      return invoice;
    });
  }

  async get(id: string, session?: ClientSession): Promise<InvoiceDocument> {
    const invoice = await this.invoices.findById(id).session(session ?? null);
    if (!invoice) throw new NotFoundException("Invoice not found");
    return invoice;
  }

  /** Edits the allowed fields only (notes). A cancelled invoice is closed. Saying what is already true writes nothing. */
  async update(id: string, dto: UpdateInvoiceDto, actor: Actor): Promise<InvoiceDocument> {
    return this.connection.transaction(async (session) => {
      const invoice = await this.get(id, session);
      if (invoice.status === "CANCELLED") {
        throw new ConflictException({ code: "INVOICE_CANCELLED", message: "A cancelled invoice cannot be edited." });
      }
      const before = invoice.toJSON();
      if (dto.notes !== undefined) invoice.notes = dto.notes || undefined;
      if (!invoice.isModified()) return invoice;
      invoice.updatedBy = new Types.ObjectId(actor.id);
      await invoice.save({ session });
      await this.audit.record(
        { entity: ENTITY, entityId: invoice.id, action: "UPDATE", before, after: invoice.toJSON(), actorId: actor.id, requestId: actor.requestId },
        session,
      );
      return invoice;
    });
  }

  /** Marks the invoice cancelled and returns every line's stock, once only. */
  async cancel(id: string, dto: CancelInvoiceDto, actor: Actor): Promise<InvoiceDocument> {
    return this.connection.transaction(async (session) => {
      const invoice = await this.get(id, session);
      const before = invoice.toJSON();
      const alreadyCancelled = () =>
        new ConflictException({ code: INVOICE_ALREADY_CANCELLED, message: "This invoice is already cancelled." });
      if (invoice.status === "CANCELLED") throw alreadyCancelled();

      // Conditional, so two parallel cancels cannot both return the stock.
      const res = await this.invoices.updateOne(
        { _id: invoice._id, status: "ISSUED" },
        { status: "CANCELLED", cancelledAt: new Date(), cancelledBy: new Types.ObjectId(actor.id), cancelReason: dto.reason, updatedBy: new Types.ObjectId(actor.id) },
        { session },
      );
      if (res.matchedCount === 0) throw alreadyCancelled();

      for (const item of invoice.items) {
        await this.stock.apply(session, {
          productId: item.productId,
          delta: item.stockQuantity,
          type: "SALE_CANCEL",
          invoiceId: invoice._id,
          note: `Cancelled ${invoice.invoiceNo}`,
          actorId: actor.id,
          allowDeleted: true,
        });
      }

      const after = await this.get(id, session);
      await this.audit.record(
        { entity: ENTITY, entityId: invoice.id, action: "CANCEL", before, after: after.toJSON(), actorId: actor.id, requestId: actor.requestId },
        session,
      );
      return after;
    });
  }

  async list(query: ListInvoicesQuery): Promise<InvoicePage> {
    const { page, pageSize, q, status, customerId, from, to, sort } = query;
    const filter: QueryFilter<Invoice> = {};
    for (const [name, value] of [["from", from], ["to", to]] as const) {
      if (value !== undefined && !isRealDate(value)) throw invalid(`${name} must be a real calendar date`);
    }
    if (from && to && from > to) throw invalid("from cannot be after to");
    if (status) filter.status = status;
    if (customerId) filter.customerId = new Types.ObjectId(customerId);
    if (from || to) {
      filter.invoiceDate = { ...(from ? { $gte: dateToStored(from) } : {}), ...(to ? { $lte: dateToStored(to) } : {}) };
    }
    if (q) {
      const text = new RegExp(escapeRegex(q), "i");
      filter.$or = [{ invoiceNo: text }, { "customer.name": text }];
    }

    const [docs, total] = await Promise.all([
      this.invoices.find(filter).sort(sortSpec(sort)).skip((page - 1) * pageSize).limit(pageSize).lean(),
      this.invoices.countDocuments(filter),
    ]);

    return {
      items: docs.map((d) => ({
        id: String(d._id),
        invoiceNo: d.invoiceNo,
        invoiceDate: d.invoiceDate,
        status: d.status,
        supplyType: d.supplyType,
        customerId: String(d.customerId),
        customerName: d.customer.name,
        itemCount: d.items.length,
        grandTotal: d.totals.grandTotal,
        hasEwayBill: !!d.ewayBill,
      })),
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    };
  }
}
