// Turns a freshly started single mongod into a one-node replica set (needed for transactions). Safe to re-run.
const { MongoClient } = require("mongodb");
(async () => {
  const client = new MongoClient("mongodb://127.0.0.1:" + (process.env.MONGO_PORT || "27017") + "/?directConnection=true", { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    try {
      await client.db("admin").command({ replSetGetStatus: 1 });
      console.log("Replica set already initiated.");
    } catch {
      await client.db("admin").command({ replSetInitiate: { _id: "rs0", members: [{ _id: 0, host: "127.0.0.1:" + (process.env.MONGO_PORT || "27017") }] } });
      console.log("Replica set initiated.");
    }
  } finally {
    await client.close();
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
