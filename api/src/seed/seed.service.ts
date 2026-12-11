import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PasswordService } from "../auth/password.service";
import type { Env } from "../config/env.schema";
import { USER_TYPE } from "../users/roles";
import { UsersService } from "../users/users.service";

export type SeedResult = { created: false } | { created: true; username: string; defaultPassword: boolean };

/** The first super admin signs in as `admin` / `admin` and must choose a new password straight away. */
export const DEFAULT_ADMIN_PASSWORD = "admin";

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Mock mode seeds on every start; real mode only through `pnpm db:seed`. */
  async onApplicationBootstrap() {
    if (this.config.get("DB_MODE", { infer: true }) === "mock") await this.run();
  }

  /**
   * Creates the first super admin when there are no users at all. Safe to call repeatedly.
   * With `ensure` (the `db:seed` command) it also creates the named super admin when other users exist but that name does not.
   * Password: `SEED_ADMIN_PASSWORD` when set (used as is), otherwise "admin" with a forced change at first sign-in.
   */
  async run(opts: { ensure?: boolean } = {}): Promise<SeedResult> {
    const username = this.config.get("SEED_ADMIN_USERNAME", { infer: true });
    if ((await this.users.count()) > 0) {
      if (!opts.ensure || (await this.users.findByUsername(username))) {
        this.logger.log("Users already exist: admin seed skipped");
        return { created: false };
      }
    }

    const configured = this.config.get("SEED_ADMIN_PASSWORD", { infer: true });
    try {
      await this.users.create({
        username,
        passwordHash: await this.passwords.hash(configured ?? DEFAULT_ADMIN_PASSWORD),
        fullName: this.config.get("SEED_ADMIN_FULL_NAME", { infer: true }),
        userType: USER_TYPE.SUPER_ADMIN,
        mustChangePassword: !configured,
      });
    } catch (err) {
      // Another instance seeded at the same moment: the unique username index stops the second insert.
      if ((err as { code?: number }).code === 11000) return { created: false };
      throw err;
    }

    this.logger.log(
      configured
        ? `Created the first super admin "${username}"`
        : `Created the first super admin "${username}" with the default password "${DEFAULT_ADMIN_PASSWORD}"; it must be changed at first sign-in`,
    );
    return { created: true, username, defaultPassword: !configured };
  }
}
