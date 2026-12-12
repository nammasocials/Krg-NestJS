// Many images per product: a `productImages` collection (one row per image, pointing at `fileAssets` by
// `fileId`). Moves each product's old single embedded `image` into it. Safe to run twice.

async function ensureCollection(db, name) {
  const existing = await db.listCollections({ name }).toArray();
  if (existing.length === 0) await db.createCollection(name);
}

export async function up(db) {
  await ensureCollection(db, "productImages");
  const rows = db.collection("productImages");
  await rows.createIndex({ productId: 1, sortOrder: 1 }, { name: "productId_sortOrder" });

  const products = db.collection("products");
  for await (const p of products.find({ image: { $exists: true } }, { projection: { image: 1 } })) {
    if (p.image?.fileId) {
      const exists = await rows.findOne({ productId: p._id, fileId: p.image.fileId });
      if (!exists) {
        const now = new Date();
        await rows.insertOne({
          productId: p._id,
          fileId: p.image.fileId,
          mime: p.image.mime,
          size: p.image.size,
          sortOrder: 0,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
    await products.updateOne({ _id: p._id }, { $unset: { image: "" } });
  }
}

export async function down(db) {
  // Puts each product's first image back as the single embedded `image`; the other images are dropped.
  const products = db.collection("products");
  const rows = db.collection("productImages");
  for await (const first of rows.find({}).sort({ productId: 1, sortOrder: 1 })) {
    await products.updateOne(
      { _id: first.productId, image: { $exists: false } },
      { $set: { image: { fileId: first.fileId, mime: first.mime, size: first.size } } },
    );
  }
  await rows.drop().catch((err) => {
    if (err.codeName !== "NamespaceNotFound") throw err;
  });
}
