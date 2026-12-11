// E10 change: super admins now have a stored password like everyone else (the license no longer holds one).
// A super admin created by the earlier version has an empty hash; give it the default password "admin" and
// force a change at the next sign-in. Super admins that already have a hash are left alone.
import { createRequire } from "node:module";
const argon2 = createRequire(import.meta.url)("argon2");

export async function up(db) {
  const users = db.collection("users");
  const hash = await argon2.hash("admin", { type: argon2.argon2id });
  await users.updateMany(
    { userType: 1, $or: [{ passwordHash: { $exists: false } }, { passwordHash: "" }] },
    { $set: { passwordHash: hash, mustChangePassword: true } },
  );
}

export async function down() {
  // The default password cannot be told apart from one a person chose later, so nothing is undone.
}
