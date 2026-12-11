// E07: the dashboard's recent-activity feed reads the newest audit rows.

export async function up(db) {
  await db.collection("auditLogs").createIndex({ createdAt: -1, _id: -1 }, { name: "createdAt_id_desc" });
}

export async function down(db) {
  await db
    .collection("auditLogs")
    .dropIndex("createdAt_id_desc")
    .catch((err) => {
      if (err.codeName !== "IndexNotFound" && err.codeName !== "NamespaceNotFound") throw err;
    });
}
