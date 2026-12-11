import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import type { HydratedDocument } from "mongoose";
import { todayIst } from "../invoices/fy";
import { type Role, USERNAME_PATTERN, USER_TYPE_CODES, type UserTypeCode, roleOf, userTypeOf } from "./roles";

@Schema({
  collection: "users",
  timestamps: true,
  versionKey: false,
  toJSON: {
    virtuals: true,
    transform: (_doc, ret: Record<string, unknown>) => {
      delete ret.passwordHash; // never leaves the API, even by accident
      delete ret.id;
      return ret;
    },
  },
})
export class User {
  /** Unique case-insensitively: the unique index (migration) uses collation strength 2. */
  @Prop({ required: true, trim: true, match: USERNAME_PATTERN })
  username!: string;

  /** argon2id, or `sha512$<hex>` for a legacy hash that is upgraded at the next login. */
  @Prop({ default: "", select: false })
  passwordHash!: string;

  @Prop({ required: true, trim: true })
  fullName!: string;

  /** 1 super admin, 2 admin, 3 user (see `userTypes`). */
  @Prop({ required: true, enum: USER_TYPE_CODES, type: Number })
  userType!: UserTypeCode;

  /** The name of `userType` (SUPER_ADMIN | ADMIN | USER). Not stored; setting it sets `userType`. */
  role!: Role;

  @Prop({ default: true })
  isActive!: boolean;

  /** True until the person has chosen their own password (new users, and after an admin reset). */
  @Prop({ default: false })
  mustChangePassword!: boolean;

  @Prop()
  passwordChangedAt?: Date;

  @Prop()
  lastLoginAt?: Date;

  /** Creation date and time in India, as written in the user list (YYYY-MM-DD / HH:mm:ss). */
  @Prop()
  c_date!: string;

  @Prop()
  c_time!: string;

  /** `UserCode` of the old system, kept for the data migration. */
  @Prop()
  legacyId?: string;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);

UserSchema.virtual("role")
  .get(function (this: { userType: number }) {
    return roleOf(this.userType);
  })
  .set(function (this: { userType: number }, role: Role) {
    this.userType = userTypeOf(role);
  });

/** Stamps c_date / c_time when a user is created (India time). */
UserSchema.pre("validate", function () {
  if (!this.c_date || !this.c_time) {
    const now = new Date();
    this.c_date = todayIst(now);
    this.c_time = new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(11, 19);
  }
});
