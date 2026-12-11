import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { type HydratedDocument, Types } from "mongoose";

export const INVOICE_STATUSES = ["ISSUED", "CANCELLED"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

const int = { validator: Number.isSafeInteger, message: "must be a whole number of paise" };

@Schema({ _id: false, versionKey: false })
export class InvoiceCustomerSnapshot {
  @Prop({ required: true }) name!: string;
  @Prop({ required: true }) gstin!: string;
  @Prop({ required: true }) stateCode!: string;
  @Prop({ type: { line: String, city: String, pincode: String }, _id: false, required: true })
  address!: { line: string; city: string; pincode: string };
  @Prop() email?: string;
  @Prop() phone?: string;
}

@Schema({ _id: false, versionKey: false })
export class InvoiceItem {
  @Prop({ required: true, min: 1 }) lineNo!: number;
  @Prop({ type: Types.ObjectId, required: true }) productId!: Types.ObjectId;
  @Prop({ required: true }) name!: string;
  @Prop({ required: true }) hsnCode!: string;
  @Prop({ required: true }) unit!: string;
  @Prop({ required: true, min: 1, validate: int }) quantity!: number;
  /** Pieces taken from stock for this line (quantity times the unit's pieces). */
  @Prop({ required: true, min: 1, validate: int }) stockQuantity!: number;
  @Prop({ required: true, min: 0, validate: int }) unitPrice!: number;
  @Prop({ required: true, min: 0, validate: int }) taxableAmount!: number;
  @Prop({ required: true, min: 0 }) gstRate!: number;
  @Prop({ required: true, min: 0 }) cgstRate!: number;
  @Prop({ required: true, min: 0, validate: int }) cgstAmount!: number;
  @Prop({ required: true, min: 0 }) sgstRate!: number;
  @Prop({ required: true, min: 0, validate: int }) sgstAmount!: number;
  @Prop({ required: true, min: 0 }) igstRate!: number;
  @Prop({ required: true, min: 0, validate: int }) igstAmount!: number;
  @Prop({ required: true, min: 0, validate: int }) lineTotal!: number;
}

@Schema({ _id: false, versionKey: false })
export class InvoiceTotals {
  @Prop({ required: true, min: 0, validate: int }) subtotal!: number;
  @Prop({ required: true, min: 0, validate: int }) cgst!: number;
  @Prop({ required: true, min: 0, validate: int }) sgst!: number;
  @Prop({ required: true, min: 0, validate: int }) igst!: number;
  /** Between -49 and +50 paise. */
  @Prop({ required: true, validate: int }) roundOff!: number;
  @Prop({ required: true, min: 0, validate: int }) grandTotal!: number;
}

@Schema({ _id: false, versionKey: false })
export class InvoiceEwayBill {
  @Prop({ type: Types.ObjectId, required: true }) fileId!: Types.ObjectId;
  @Prop({ required: true }) mime!: string;
  @Prop({ required: true, min: 1 }) size!: number;
}

/**
 * An issued GST invoice. Never edited: a mistake is cancelled and issued again. Customer and product
 * details are copied onto it, so later edits to those never change an issued invoice.
 */
@Schema({
  collection: "invoices",
  timestamps: true,
  versionKey: false,
  toJSON: {
    transform: (_doc, ret: Record<string, unknown>) => {
      ret.id = String(ret._id);
      delete ret._id;
      return ret;
    },
  },
})
export class Invoice {
  @Prop({ required: true, unique: true }) invoiceNo!: string;
  /** UTC midnight of the India calendar date of issue. */
  @Prop({ required: true }) invoiceDate!: Date;
  @Prop({ required: true, match: /^[0-9]{4}-[0-9]{2}$/ }) financialYear!: string;
  @Prop({ type: String, enum: INVOICE_STATUSES, default: "ISSUED" }) status!: InvoiceStatus;
  @Prop({ type: String, enum: ["INTRA", "INTER"], required: true }) supplyType!: "INTRA" | "INTER";
  @Prop({ type: Types.ObjectId, required: true }) customerId!: Types.ObjectId;
  @Prop({ type: InvoiceCustomerSnapshot, required: true }) customer!: InvoiceCustomerSnapshot;
  @Prop({ type: [InvoiceItem], required: true }) items!: InvoiceItem[];
  @Prop({ type: InvoiceTotals, required: true }) totals!: InvoiceTotals;
  @Prop({ type: InvoiceEwayBill }) ewayBill?: InvoiceEwayBill;
  @Prop() cancelledAt?: Date;
  @Prop({ type: Types.ObjectId }) cancelledBy?: Types.ObjectId;
  @Prop({ trim: true, maxlength: 300 }) cancelReason?: string;
  /** Free text shown under the footer; the one thing besides the e-way bill that can be edited after issue. */
  @Prop({ trim: true, maxlength: 300 }) notes?: string;
  /** `InvoiceCode` of the old system, kept for the data migration. */
  @Prop() legacyId?: string;
  @Prop({ type: Types.ObjectId }) createdBy?: Types.ObjectId;
  @Prop({ type: Types.ObjectId }) updatedBy?: Types.ObjectId;
}

export type InvoiceDocument = HydratedDocument<Invoice>;
export const InvoiceSchema = SchemaFactory.createForClass(Invoice);

/** `_id` is the financial year; `lastNo` is bumped inside the invoice transaction. */
@Schema({ collection: "invoiceCounters", versionKey: false })
export class InvoiceCounter {
  @Prop({ type: String, required: true }) _id!: string;
  @Prop({ required: true, default: 0 }) lastNo!: number;
}
export const InvoiceCounterSchema = SchemaFactory.createForClass(InvoiceCounter);
