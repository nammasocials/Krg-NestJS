// Connection test used by NSInvoiceManager: reads MONGODB_URI, connects, and checks it is a replica set
// (invoices need transactions). Exit codes: 0 = ok, 1 = cannot connect, 2 = connected but not a replica set.
const { MongoClient } = require("mongodb");
(async () => {
  const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
  try {
    await client.connect();
    const hello = await client.db("admin").command({ hello: 1 });
    if (!hello.setName && hello.msg !== "isdbgrid") {
      console.error("Connected, but this MongoDB is not a replica set. Invoices need transactions: use Atlas or a replica set.");
      process.exitCode = 2;
      return;
    }
    console.log("Connected (" + (hello.setName ? "replica set " + hello.setName : "sharded cluster") + ").");
  } catch (e) {
    console.error("Could not connect: " + (e && e.message ? e.message : e));
    process.exitCode = 1;
  } finally {
    await client.close().catch(() => {});
  }
})();
