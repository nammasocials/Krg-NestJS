// E10: user types (1 super admin, 2 admin, 3 user) as numbers, creation date/time columns, first-login flag.
// Super admins no longer have a stored password: it comes from the license file.

const TYPES = [
  { _id: 1, name: "SUPER_ADMIN", label: "Super admin", description: "Everything except the license; password comes from the license file" },
  { _id: 2, name: "ADMIN", label: "Admin", description: "Everything including settings and user management (not super admins)" },
  { _id: 3, name: "USER", label: "User", description: "Create, view and edit products, customers and invoices; no delete or cancel; settings read-only" },
];
const BY_ROLE = { SUPER_ADMIN: 1, ADMIN: 2, USER: 3 };
const IST_MS = 5.5 * 3600 * 1000;

export async function up(db) {
  if ((await db.listCollections({ name: "userTypes" }).toArray()).length === 0) await db.createCollection("userTypes");
  for (const t of TYPES) await db.collection("userTypes").updateOne({ _id: t._id }, { $set: t }, { upsert: true });

  const users = db.collection("users");
  for await (const u of users.find({ userType: { $exists: false } })) {
    const userType = BY_ROLE[u.role] ?? 2;
    const ist = new Date((u.createdAt ?? new Date()).getTime() + IST_MS).toISOString();
    await users.updateOne(
      { _id: u._id },
      {
        $set: {
          userType,
          c_date: ist.slice(0, 10),
          c_time: ist.slice(11, 19),
          mustChangePassword: false,
          ...(userType === 1 && { passwordHash: "" }),
        },
        $unset: { role: "" },
      },
    );
  }
}

export async function down(db) {
  const users = db.collection("users");
  for await (const u of users.find({ userType: { $exists: true } })) {
    const role = TYPES.find((t) => t._id === u.userType)?.name ?? "ADMIN";
    await users.updateOne(
      { _id: u._id },
      { $set: { role }, $unset: { userType: "", c_date: "", c_time: "", mustChangePassword: "", passwordChangedAt: "" } },
    );
  }
  await db.collection("userTypes").drop().catch((err) => {
    if (err.codeName !== "NamespaceNotFound") throw err;
  });
}
