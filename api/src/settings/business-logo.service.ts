import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectConnection, InjectModel } from "@nestjs/mongoose";
import type { ReadStream } from "node:fs";
import { type Connection, type Model, Types } from "mongoose";
import { AuditService } from "../audit/audit.service";
import type { Actor } from "../customers/customers.service";
import { FileAsset } from "../files/file-asset.schema";
import { checkImageUpload } from "../files/image-upload";
import { StorageService } from "../files/storage.service";
import { BusinessProfileService } from "./business-profile.service";

const ENTITY = "Setting";
const FOLDER = "business";

@Injectable()
export class BusinessLogoService {
  constructor(
    @InjectModel(FileAsset.name) private readonly assets: Model<FileAsset>,
    @InjectConnection() private readonly connection: Connection,
    private readonly profiles: BusinessProfileService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  async put(file: Express.Multer.File | undefined, actor: Actor) {
    await this.profiles.get(); // 404 before anything is written to disk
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
      const profile = await this.profiles.get(session);
      const before = profile.toJSON();
      const previous = profile.logo?.fileId;
      profile.logo = { fileId: asset._id, mime: kind.mime, size: stored.size };
      profile.updatedBy = new Types.ObjectId(actor.id);
      await profile.save({ session });
      await this.assets.updateOne({ _id: asset._id }, { status: "ATTACHED" }, { session });
      if (previous) await this.assets.updateOne({ _id: previous }, { status: "ORPHANED" }, { session });
      await this.audit.record(
        { entity: ENTITY, entityId: "businessProfile", action: "UPDATE", before, after: profile.toJSON(), actorId: actor.id, requestId: actor.requestId },
        session,
      );
      return profile.toJSON();
    });
  }

  async read(): Promise<{ stream: ReadStream; mime: string; size: number; sha256: string }> {
    const profile = await this.profiles.get();
    if (!profile.logo) throw new NotFoundException("Business profile has no logo");
    const asset = await this.assets.findById(profile.logo.fileId).lean();
    if (!asset || !(await this.storage.exists(asset.storageKey))) throw new NotFoundException("Logo file not found");
    return { stream: this.storage.read(asset.storageKey), mime: asset.mime, size: asset.size, sha256: asset.sha256 };
  }

  async remove(actor: Actor): Promise<void> {
    await this.connection.transaction(async (session) => {
      const profile = await this.profiles.get(session);
      const previous = profile.logo?.fileId;
      if (!previous) throw new NotFoundException("Business profile has no logo");
      const before = profile.toJSON();
      profile.logo = undefined;
      profile.updatedBy = new Types.ObjectId(actor.id);
      await profile.save({ session });
      await this.assets.updateOne({ _id: previous }, { status: "ORPHANED" }, { session });
      await this.audit.record(
        { entity: ENTITY, entityId: "businessProfile", action: "UPDATE", before, after: profile.toJSON(), actorId: actor.id, requestId: actor.requestId },
        session,
      );
    });
  }
}
