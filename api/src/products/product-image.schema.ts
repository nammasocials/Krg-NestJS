import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { type HydratedDocument, Schema as MongooseSchema, Types } from "mongoose";

/**
 * One image of a product; a product has many. `fileId` is the id of the row in `fileAssets` (the shared
 * images table) that holds the bytes' metadata. The image with the lowest `sortOrder` is the cover.
 */
@Schema({ collection: "productImages", timestamps: true, versionKey: false })
export class ProductImage {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  productId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  fileId!: Types.ObjectId;

  @Prop({ required: true })
  mime!: string;

  @Prop({ required: true, min: 1 })
  size!: number;

  @Prop({ required: true, min: 0, default: 0 })
  sortOrder!: number;

  @Prop({ type: Types.ObjectId })
  createdBy?: Types.ObjectId;
}

export type ProductImageDocument = HydratedDocument<ProductImage>;
export const ProductImageSchema = SchemaFactory.createForClass(ProductImage);
ProductImageSchema.index({ productId: 1, sortOrder: 1 });
