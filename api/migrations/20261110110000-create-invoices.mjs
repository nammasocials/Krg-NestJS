// E06-T051: invoices and invoiceCounters, with the indexes of doc 03 section 4.

async function ensureCollection(db, name) {
  const existing = await db.listCollections({ name }).toArray();
  if (existing.length === 0) await db.createCollection(name);
}

export async function up(db) {
  await ensureCollection(db, "invoices");
  await ensureCollection(db, "invoiceCounters");
  const invoices = db.collection("invoices");
  await invoices.createIndex({ invoiceNo: 1 }, { name: "invoiceNo_unique", unique: true });
  await invoices.createIndex({ customerId: 1, invoiceDate: -1 }, { name: "customer_date" });
  await invoices.createIndex({ invoiceDate: -1, _id: -1 }, { name: "date_id_desc" });
  await invoices.createIndex({ status: 1, invoiceDate: -1 }, { name: "status_date" });
}

export async function down(db) {
  for (const name of ["invoices", "invoiceCounters"]) {
    await db
      .collection(name)
      .drop()
      .catch((err) => {
        if (err.codeName !== "NamespaceNotFound") throw err;
      });
  }
}
