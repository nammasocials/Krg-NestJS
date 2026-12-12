import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectConnection, InjectModel } from "@nestjs/mongoose";
import type { ReadStream } from "node:fs";
import { type ClientSession, type Connection, type Model, Types } from "mongoose";
import { AuditService } from "../audit/audit.service";
import type { Actor } from "../customers/customers.service";
import { FileAsset } from "../files/file-asset.schema";
import { checkImageUpload } from "../files/image-upload";
import { StorageService } from "../files/storage.service";
import { ProductImage } from "./product-image.schema";
import { ProductsService } from "./products.service";

export const MAX_PRODUCT_IMAGES = 10;

export interface ImageFile {
  stream: ReadStream;
  mime: string;
  size: number;
  sha256: string;
}

export interface ProductImageInfo {
  id: string;
  mime: string;
  size: number;
  sortOrder: number;
}

const ENTITY = "product";
const FOLDER = "products";

/** Upload, download, ordering and removal of a product's images (same storage and rules as customer logos). */
@Injectable()
export class ProductImageService {
  constructor(
    @InjectModel(ProductImage.name) private readonly images: Model<ProductImage>,
    @InjectModel(FileAsset.name) private readonly assets: Model<FileAsset>,
    @InjectConnection() private readonly connection: Connection,
    private readonly productService: ProductsService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  private async ids(productId: string, session?: ClientSession): Promise<string[]> {
    const rows = await this.images
      .find({ productId })
      .sort({ sortOrder: 1, _id: 1 })
      .session(session ?? null)
      .lean();
    return rows.map((r) => String(r._id));
  }

  async list(id: string): Promise<ProductImageInfo[]> {
    await this.productService.get(id);
    const rows = await this.images.find({ productId: id }).sort({ sortOrder: 1, _id: 1 }).lean();
    return rows.map((r) => ({ id: String(r._id), mime: r.mime, size: r.size, sortOrder: r.sortOrder }));
  }

  /** Stores the image and adds it at the end of the product's images, audited. Returns the new list. */
  async add(id: string, file: Express.Multer.File | undefined, actor: Actor): Promise<ProductImageInfo[]> {
    await this.productService.get(id); // 404 before anything is written to disk
    if ((await this.images.countDocuments({ productId: id })) >= MAX_PRODUCT_IMAGES) throw this.tooMany();
    const { kind, buffer } = checkImageUpload(file);

    const stored = await this.storage.save(FOLDER, buffer, kind.ext);
    // Saved on disk but not attached yet: PENDING until the transaction below succeeds.
    const asset = await this.assets.create({
      storageKey: stored.storageKey,
      mime: kind.mime,
      size: stored.size,
      sha256: stored.sha256,
      status: "PENDING",
      createdBy: new Types.ObjectId(actor.id),
    });

    await this.connection.transaction(async (session) => {
      const product = await this.productService.get(id, session);
      const before = await this.ids(id, session);
      if (before.length >= MAX_PRODUCT_IMAGES) throw this.tooMany();
      const last = await this.images.findOne({ productId: id }).sort({ sortOrder: -1 }).session(session).lean();

      const [row] = await this.images.create(
        [
          {
            productId: product._id,
            fileId: asset._id,
            mime: kind.mime,
            size: stored.size,
            sortOrder: last ? last.sortOrder + 1 : 0,
            createdBy: new Types.ObjectId(actor.id),
          },
        ],
        { session },
      );
      await this.assets.updateOne({ _id: asset._id }, { status: "ATTACHED" }, { session });
      await this.record(product.id, before, [...before, String(row._id)], actor, session);
    });
    return this.list(id);
  }

  /** The bytes of one image of the product. */
  async read(id: string, imageId: string): Promise<ImageFile> {
    await this.productService.get(id);
    const row = await this.images.findOne({ _id: imageId, productId: id }).lean();
    if (!row) throw new NotFoundException("Image not found");
    return this.open(row.fileId);
  }

  /** The cover (first) image, or 404 when the product has none. */
  async readCover(id: string): Promise<ImageFile> {
    await this.productService.get(id);
    const row = await this.images.findOne({ productId: id }).sort({ sortOrder: 1, _id: 1 }).lean();
    if (!row) throw new NotFoundException("Product has no image");
    return this.open(row.fileId);
  }

  /** Removes one image from the product. The file stays on disk until a clean-up job removes unused files. */
  async remove(id: string, imageId: string, actor: Actor): Promise<void> {
    await this.connection.transaction(async (session) => {
      const product = await this.productService.get(id, session);
      const row = await this.images.findOneAndDelete({ _id: imageId, productId: id }, { session });
      if (!row) throw new NotFoundException("Image not found");
      await this.assets.updateOne({ _id: row.fileId }, { status: "ORPHANED" }, { session });
      const after = await this.ids(id, session);
      await this.record(product.id, [...after, imageId], after, actor, session);
    });
  }

  /** `ids` must be exactly the product's current images, in the wanted order. */
  async reorder(id: string, ids: string[], actor: Actor): Promise<ProductImageInfo[]> {
    await this.connection.transaction(async (session) => {
      const product = await this.productService.get(id, session);
      const before = await this.ids(id, session);
      if (ids.length !== before.length || !ids.every((x) => before.includes(x))) {
        throw new BadRequestException("ids must list every image of the product exactly once.");
      }
      await this.images.bulkWrite(
        ids.map((imageId, sortOrder) => ({ updateOne: { filter: { _id: imageId, productId: id }, update: { $set: { sortOrder } } } })),
        { session },
      );
      if (ids.join() !== before.join()) await this.record(product.id, before, ids, actor, session);
    });
    return this.list(id);
  }

  private async open(fileId: Types.ObjectId): Promise<ImageFile> {
    const asset = await this.assets.findById(fileId).lean();
    if (!asset || !(await this.storage.exists(asset.storageKey))) throw new NotFoundException("Image file not found");
    return { stream: this.storage.read(asset.storageKey), mime: asset.mime, size: asset.size, sha256: asset.sha256 };
  }

  private tooMany() {
    return new ConflictException({
      code: "PRODUCT_IMAGE_LIMIT",
      message: `A product can have at most ${MAX_PRODUCT_IMAGES} images.`,
    });
  }

  private record(productId: string, before: string[], after: string[], actor: Actor, session: ClientSession) {
    return this.audit.record(
      {
        entity: ENTITY,
        entityId: productId,
        action: "UPDATE",
        before: { images: before },
        after: { images: after },
        actorId: actor.id,
        requestId: actor.requestId,
      },
      session,
    );
  }
}
