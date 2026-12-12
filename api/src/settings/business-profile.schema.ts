import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { type HydratedDocument, Types } from "mongoose";
import { stateCodeOf } from "../customers/gstin";
import { DEFAULT_NUMBER_TEMPLATE } from "../invoices/number-template";
import { DEFAULT_SET_NAME, DEFAULT_SET_SIZE, SET_SIZE_MAX, SET_SIZE_MIN } from "../products/units";

export const BUSINESS_PROFILE_ID = "businessProfile";

@Schema({ _id: false, versionKey: false })
export class BusinessLogo {
  @Prop({ type: Types.ObjectId, required: true })
  fileId!: Types.ObjectId;

  @Prop({ required: true })
  mime!: string;

  @Prop({ required: true, min: 1 })
  size!: number;
}

/** The issuer of invoices. One document; `stateCode` decides intra- or inter-state supply. */
@Schema({
  collection: "settings",
  timestamps: true,
  versionKey: false,
  toJSON: {
    transform: (_doc, ret: Record<string, unknown>) => {
      delete ret._id;
      return ret;
    },
  },
})
export class BusinessProfile {
  @Prop({ type: String, required: true })
  _id!: string;

  @Prop({ required: true, trim: true, minlength: 2, maxlength: 100 })
  name!: string;

  @Prop({ required: true, uppercase: true, trim: true, match: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/ })
  gstin!: string;

  @Prop({ required: true, match: /^[0-9]{2}$/ })
  stateCode!: string;

  @Prop({ required: true, trim: true, minlength: 5, maxlength: 300 })
  address!: string;

  @Prop({ required: true, uppercase: true, trim: true, match: /^[A-Z0-9]{2,10}$/ })
  invoicePrefix!: string;

  /** See invoices/number-template.ts. Profiles saved before this field existed read as the default. */
  @Prop({ default: DEFAULT_NUMBER_TEMPLATE, uppercase: true, trim: true, maxlength: 40 })
  invoiceNumberTemplate!: string;

  @Prop({ trim: true, maxlength: 300 })
  invoiceFooter?: string;

  /** What a set of items is called on the products page (default "Pack"). */
  @Prop({ default: DEFAULT_SET_NAME, trim: true, minlength: 1, maxlength: 20 })
  setName!: string;

  /** How many pieces one set holds (default 10). */
  @Prop({ type: Number, default: DEFAULT_SET_SIZE, min: SET_SIZE_MIN, max: SET_SIZE_MAX, validate: Number.isInteger })
  setSize!: number;

  @Prop({ type: BusinessLogo })
  logo?: BusinessLogo;

  @Prop({ type: Types.ObjectId })
  updatedBy?: Types.ObjectId;
}

export type BusinessProfileDocument = HydratedDocument<BusinessProfile>;
export const BusinessProfileSchema = SchemaFactory.createForClass(BusinessProfile);

BusinessProfileSchema.pre("validate", function () {
  if (this.gstin) this.stateCode = stateCodeOf(this.gstin);
});
