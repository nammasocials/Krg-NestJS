import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectConnection, InjectModel } from "@nestjs/mongoose";
import { type Connection, type Model, Types } from "mongoose";
import { AuditService } from "../audit/audit.service";
import { PasswordService } from "../auth/password.service";
import { TokenService } from "../auth/token.service";
import { isDuplicateKey } from "../customers/customers.service";
import { type Role, USER_TYPE, type UserTypeCode } from "../users/roles";
import { User, type UserDocument } from "../users/user.schema";
import type { CreateUserDto, UpdateUserDto } from "./dto/user.dto";

export interface UserView {
  id: string;
  username: string;
  fullName: string;
  userType: UserTypeCode;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
  c_date: string;
  c_time: string;
  lastLoginAt: string | null;
}

export interface UserActor {
  id: string;
  role: Role;
  requestId?: string;
}

const ENTITY = "User";
export const toView = (u: UserDocument): UserView => ({
  id: u.id,
  username: u.username,
  fullName: u.fullName,
  userType: u.userType,
  role: u.role,
  isActive: u.isActive,
  mustChangePassword: u.mustChangePassword,
  c_date: u.c_date,
  c_time: u.c_time,
  lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
});

const forbid = (msg: string) => new ForbiddenException(msg);

@Injectable()
export class UserAdminService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectConnection() private readonly connection: Connection,
    private readonly audit: AuditService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
  ) {}

  async list(): Promise<UserView[]> {
    const rows = await this.users.find().sort({ userType: 1, username: 1 }).collation({ locale: "en", strength: 2 }).exec();
    return rows.map(toView);
  }

  async create(dto: CreateUserDto, actor: UserActor): Promise<UserView> {
    this.assertMayManageType(actor, dto.userType);
    // Whoever is added (super admins too) gets a temporary password and must choose their own at first sign-in.
    const passwordHash = await this.passwords.hash(dto.password);
    try {
      return await this.connection.transaction(async (session) => {
        const [user] = await this.users.create(
          [{ username: dto.username, fullName: dto.fullName, userType: dto.userType, passwordHash, mustChangePassword: true }],
          { session },
        );
        await this.audit.record({ entity: ENTITY, entityId: user.id, action: "CREATE", after: toView(user), actorId: actor.id, requestId: actor.requestId }, session);
        return toView(user);
      });
    } catch (err) {
      if (isDuplicateKey(err)) throw new ConflictException({ code: "USERNAME_EXISTS", message: "That username is already taken" });
      throw err;
    }
  }

  async update(id: string, dto: UpdateUserDto, actor: UserActor): Promise<UserView> {
    const target = await this.find(id);
    this.assertMayManageType(actor, target.userType);
    if (dto.userType !== undefined) this.assertMayManageType(actor, dto.userType);
    const renaming = dto.username !== undefined && dto.username.toLowerCase() !== target.username.toLowerCase();
    if (renaming && actor.role !== "SUPER_ADMIN") throw forbid("Only a super admin can change someone else's username");

    const self = target.id === actor.id;
    if (self && dto.userType !== undefined && dto.userType !== target.userType) throw new BadRequestException("You cannot change your own user type");
    if (self && dto.isActive === false) throw new BadRequestException("You cannot deactivate yourself");

    const losesSuperAdmin =
      target.userType === USER_TYPE.SUPER_ADMIN && target.isActive && (dto.isActive === false || (dto.userType !== undefined && dto.userType !== USER_TYPE.SUPER_ADMIN));
    if (losesSuperAdmin && (await this.users.countDocuments({ userType: USER_TYPE.SUPER_ADMIN, isActive: true })) <= 1) {
      throw new ConflictException({ code: "LAST_SUPER_ADMIN", message: "There must always be one active super admin" });
    }

    return this.connection.transaction(async (session) => {
      const doc = (await this.users.findById(id).session(session)) as UserDocument;
      const before = toView(doc);
      if (dto.username !== undefined) doc.username = dto.username;
      if (dto.fullName !== undefined) doc.fullName = dto.fullName;
      if (dto.isActive !== undefined) doc.isActive = dto.isActive;
      if (dto.userType !== undefined && dto.userType !== doc.userType) {
        doc.userType = dto.userType;
      }
      if (!doc.isModified()) return before;
      await doc.save({ session });
      await this.audit.record({ entity: ENTITY, entityId: doc.id, action: "UPDATE", before, after: toView(doc), actorId: actor.id, requestId: actor.requestId }, session);
      return toView(doc);
    }).catch((err: unknown) => {
      if (isDuplicateKey(err)) throw new ConflictException({ code: "USERNAME_EXISTS", message: "That username is already taken" });
      throw err;
    }).then(async (view) => {
      // A deactivated or re-typed user is signed out everywhere (old access tokens expire within minutes).
      if (dto.isActive === false || dto.userType !== undefined) await this.tokens.revokeAllForUser(id);
      return view;
    });
  }

  async resetPassword(id: string, password: string, actor: UserActor): Promise<UserView> {
    const target = await this.find(id);
    this.assertMayManageType(actor, target.userType);
    if (target.id === actor.id) throw new BadRequestException("Use Change password for your own account");

    await this.users.updateOne({ _id: target._id }, { $set: { passwordHash: await this.passwords.hash(password), mustChangePassword: true, passwordChangedAt: new Date() } });
    await this.tokens.revokeAllForUser(target._id);
    const after = (await this.find(id)) as UserDocument;
    // The audit row says a reset happened, never the password.
    await this.audit.record({ entity: ENTITY, entityId: id, action: "UPDATE", before: toView(target), after: { ...toView(after), passwordReset: true }, actorId: actor.id, requestId: actor.requestId });
    return toView(after);
  }

  /** Everyone may rename themselves; the rest of the profile is changed by someone with rights over it. */
  async changeOwnUsername(username: string, actor: UserActor): Promise<UserView> {
    const user = await this.find(actor.id);
    if (user.username === username) return toView(user);
    try {
      return await this.connection.transaction(async (session) => {
        const doc = (await this.users.findById(actor.id).session(session)) as UserDocument;
        const before = toView(doc);
        doc.username = username;
        await doc.save({ session });
        await this.audit.record({ entity: ENTITY, entityId: doc.id, action: "UPDATE", before, after: toView(doc), actorId: actor.id, requestId: actor.requestId }, session);
        return toView(doc);
      });
    } catch (err) {
      if (isDuplicateKey(err)) throw new ConflictException({ code: "USERNAME_EXISTS", message: "That username is already taken" });
      throw err;
    }
  }

  private async find(id: string): Promise<UserDocument> {
    const user = Types.ObjectId.isValid(id) ? await this.users.findById(id).exec() : null;
    if (!user) throw new NotFoundException("User not found");
    return user;
  }

  /** Super admins manage everyone; admins manage admins and users only; nobody else manages anyone. */
  private assertMayManageType(actor: UserActor, type: number) {
    if (actor.role === "SUPER_ADMIN") return;
    if (actor.role === "ADMIN" && type !== USER_TYPE.SUPER_ADMIN) return;
    throw forbid("Only a super admin can manage super admins");
  }
}
