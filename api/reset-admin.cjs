// Recovery helper (local testing): sets a password back to the default "admin" and forces a change at the next sign-in.
// Reads MONGODB_URI and either RESET_USER (one user) or RESET_ALL_SUPER_ADMINS=1 (every super admin) from the environment.
// Exit codes: 0 = done, 2 = no such user.
const { MongoClient } = require("mongodb");
const argon2 = require("argon2");
(async () => {
  const uri = process.env.MONGODB_URI;
  const name = (process.env.RESET_USER || "").trim();
  const allSuper = process.env.RESET_ALL_SUPER_ADMINS === "1";
  if (!uri || (!name && !allSuper)) {
    console.error("MONGODB_URI and RESET_USER (or RESET_ALL_SUPER_ADMINS=1) are required.");
    process.exit(1);
  }
  const client = new MongoClient(uri);
  await client.connect();
  try {
    const db = client.db();
    if (allSuper) {
      const supers = await db.collection("users").find({ userType: 1 }).toArray();
      if (supers.length === 0) {
        console.error("There are no super admins.");
        process.exit(2);
      }
      const hash = await argon2.hash("admin", { type: argon2.argon2id });
      const ids = supers.map((u) => u._id);
      await db.collection("users").updateMany({ _id: { $in: ids } }, { $set: { passwordHash: hash, mustChangePassword: true, passwordChangedAt: new Date() } });
      await db.collection("refreshTokens").deleteMany({ userId: { $in: ids } });
      console.log(`Password of every super admin (${supers.map((u) => u.username).join(", ")}) is now "admin"; each must choose a new one at the next sign-in.`);
      return;
    }
    const user = await db.collection("users").findOne({ username: name }, { collation: { locale: "en", strength: 2 } });
    if (!user) {
      console.error(`No user named "${name}".`);
      process.exit(2);
    }
    const passwordHash = await argon2.hash("admin", { type: argon2.argon2id });
    await db.collection("users").updateOne({ _id: user._id }, { $set: { passwordHash, mustChangePassword: true, passwordChangedAt: new Date() } });
    await db.collection("refreshTokens").deleteMany({ userId: user._id });
    console.log(`Password of "${user.username}" is now "admin"; a new one must be chosen at the next sign-in.`);
  } finally {
    await client.close();
  }
})().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
