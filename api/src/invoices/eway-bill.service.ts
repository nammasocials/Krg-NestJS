import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectConnection, InjectModel } from "@nestjs/mongoose";
import type { ReadStream } from "node:fs";
import { type Connection, type Model, Types } from "mongoose";
import { AuditService } from "../audit/audit.service";
import type { Actor } from "../customers/customers.service";
import { FileAsset } from "../files/file-asset.schema";
import { checkImageUpload } from "../files/image-upload";
import { StorageService } from "../files/storage.service";
import { InvoicesService } from "./invoices.service";

const FOLDER = "invoices";

/** The optional e-way bill image of an issued invoice. */
@Injectable()
export class EwayBillService {
  constructor(
    @InjectModel(FileAsset.name) private readonly assets: Model<FileAsset>,
    @InjectConnection() private readonly connection: Connection,
    private readonly invoices: InvoicesService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  async put(id: string, file: Express.Multer.File | undefined, actor: Actor) {
    const current = await this.invoices.get(id);
    if (current.status === "CANCELLED") throw cancelled();
    const { kind, buffer } = checkImageUpload(file);
    const stored = await this.storage.save(FOLDER, buffer, kind.ext);
    const asset = await this.assets.create({
      storageKey: stored.storageKey,
      mime: kind.mime,
      size: stored.size,
      sha256: stored.sha256,
      status: "PENDING",
      createdBy: new Types.ObjectId(actor.id),
    });

    return this.connection.transaction(async (session) => {
      const invoice = await this.invoices.get(id, session);
      if (invoice.status === "CANCELLED") throw cancelled();
      const before = invoice.toJSON();
      const previous = invoice.ewayBill?.fileId;
      invoice.ewayBill = { fileId: asset._id, mime: kind.mime, size: stored.size };
      invoice.updatedBy = new Types.ObjectId(actor.id);
      await invoice.save({ session });
      await this.assets.updateOne({ _id: asset._id }, { status: "ATTACHED" }, { session });
      if (previous) await this.assets.updateOne({ _id: previous }, { status: "ORPHANED" }, { session });
      await this.audit.record(
        { entity: "invoice", entityId: invoice.id, action: "UPDATE", before, after: invoice.toJSON(), actorId: actor.id, requestId: actor.requestId },
        session,
      );
      return invoice.toJSON();
    });
  }

  async read(id: string): Promise<{ stream: ReadStream; mime: string; size: number; sha256: string }> {
    const invoice = await this.invoices.get(id);
    if (!invoice.ewayBill) throw new NotFoundException("Invoice has no e-way bill");
    const asset = await this.assets.findById(invoice.ewayBill.fileId).lean();
    if (!asset || !(await this.storage.exists(asset.storageKey))) throw new NotFoundException("E-way bill file not found");
    return { stream: this.storage.read(asset.storageKey), mime: asset.mime, size: asset.size, sha256: asset.sha256 };
  }

  async remove(id: string, actor: Actor): Promise<void> {
    await this.connection.transaction(async (session) => {
      const invoice = await this.invoices.get(id, session);
      const previous = invoice.ewayBill?.fileId;
      if (!previous) throw new NotFoundException("Invoice has no e-way bill");
      const before = invoice.toJSON();
      invoice.ewayBill = undefined;
      invoice.updatedBy = new Types.ObjectId(actor.id);
      await invoice.save({ session });
      await this.assets.updateOne({ _id: previous }, { status: "ORPHANED" }, { session });
      await this.audit.record(
        { entity: "invoice", entityId: invoice.id, action: "UPDATE", before, after: invoice.toJSON(), actorId: actor.id, requestId: actor.requestId },
        session,
      );
    });
  }
}

const cancelled = () => new ConflictException({ code: "INVOICE_CANCELLED", message: "A cancelled invoice cannot take an e-way bill." });
