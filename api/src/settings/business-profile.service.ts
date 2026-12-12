import { Injectable, NotFoundException, type OnModuleInit } from "@nestjs/common";
import { InjectConnection, InjectModel } from "@nestjs/mongoose";
import { type ClientSession, type Connection, type Model, Types } from "mongoose";
import { AuditService } from "../audit/audit.service";
import { changedFields, sanitize, type Snapshot } from "../audit/diff";
import type { Actor } from "../customers/customers.service";
import {
  BUSINESS_PROFILE_ID,
  BusinessProfile,
  type BusinessProfileDocument,
} from "./business-profile.schema";
import { configurePack } from "../products/units";
import type { SaveBusinessProfileDto } from "./dto/save-business-profile.dto";

export const BUSINESS_PROFILE_MISSING = "BUSINESS_PROFILE_MISSING";
const ENTITY = "Setting";

@Injectable()
export class BusinessProfileService implements OnModuleInit {
  constructor(
    @InjectModel(BusinessProfile.name) private readonly profiles: Model<BusinessProfile>,
    @InjectConnection() private readonly connection: Connection,
    private readonly audit: AuditService,
  ) {}

  /** Loads the saved set name and size so stock maths uses them from the first request. */
  async onModuleInit(): Promise<void> {
    try {
      const p = await this.profiles.findById(BUSINESS_PROFILE_ID, { setName: 1, setSize: 1 }).lean<{ setName?: string; setSize?: number }>();
      if (p) configurePack(p.setName ?? "", p.setSize ?? 0);
    } catch {
      // Defaults stay in force; the next save applies the setting.
    }
  }

  /** `404 BUSINESS_PROFILE_MISSING` when the profile was never saved. */
  async get(session?: ClientSession): Promise<BusinessProfileDocument> {
    const profile = await this.profiles.findById(BUSINESS_PROFILE_ID).session(session ?? null);
    if (!profile) {
      throw new NotFoundException({ code: BUSINESS_PROFILE_MISSING, message: "The business profile has not been set up yet." });
    }
    return profile;
  }

  async save(dto: SaveBusinessProfileDto, actor: Actor): Promise<BusinessProfileDocument> {
    return this.connection.transaction(async (session) => {
      const existing = await this.profiles.findById(BUSINESS_PROFILE_ID).session(session);
      const by = new Types.ObjectId(actor.id);

      if (!existing) {
        const [created] = await this.profiles.create(
          [{ _id: BUSINESS_PROFILE_ID, ...dto, updatedBy: by }],
          { session },
        );
        await this.audit.record(
          { entity: ENTITY, entityId: BUSINESS_PROFILE_ID, action: "CREATE", after: created.toJSON(), actorId: actor.id, requestId: actor.requestId },
          session,
        );
        configurePack(created.setName, created.setSize);
        return created;
      }

      const before = existing.toJSON();
      // Leaving the template out keeps the current one.
      existing.set({ ...dto, invoiceFooter: dto.invoiceFooter || undefined, invoiceNumberTemplate: dto.invoiceNumberTemplate ?? existing.invoiceNumberTemplate, setName: dto.setName ?? existing.setName, setSize: dto.setSize ?? existing.setSize });
      await existing.validate();
      const after = existing.toJSON();
      // Saving what is already saved is not an edit: no write, no audit row.
      if (changedFields(sanitize(before) as Snapshot, sanitize(after) as Snapshot).length === 0) {
        configurePack(existing.setName, existing.setSize);
        return existing;
      }

      existing.updatedBy = by;
      await existing.save({ session });
      await this.audit.record(
        { entity: ENTITY, entityId: BUSINESS_PROFILE_ID, action: "UPDATE", before, after: existing.toJSON(), actorId: actor.id, requestId: actor.requestId },
        session,
      );
      configurePack(existing.setName, existing.setSize);
      return existing;
    });
  }
}
