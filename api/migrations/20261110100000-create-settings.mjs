// E06-T047: single-document settings collection (_id is the key, e.g. "businessProfile").

export async function up(db) {
  const existing = await db.listCollections({ name: "settings" }).toArray();
  if (existing.length === 0) await db.createCollection("settings");
}

export async function down(db) {
  await db
    .collection("settings")
    .drop()
    .catch((err) => {
      if (err.codeName !== "NamespaceNotFound") throw err;
    });
}
