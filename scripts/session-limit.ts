// Shows, resets or raises the couples' session limit (spec §7.1).
//   npm run sessions:limit                              every couple's count
//   npm run sessions:limit -- --couple C01 --limit 15   let one couple have 15
//   npm run sessions:limit -- --couple C01 --reset      count again from 0 (or --all --reset)
// A reset only moves the date the count starts from: no session or survey is deleted.
import { parseArgs } from "node:util";
import { MongoClient } from "mongodb";
import { MAX_SESSIONS, countedSessions } from "../lib/session/limit.ts";

async function main() {
  const { values: v } = parseArgs({
    options: {
      couple: { type: "string" },
      all: { type: "boolean" },
      reset: { type: "boolean" },
      limit: { type: "string" },
    },
  });
  const code = v.couple?.trim().toUpperCase();
  const limit = v.limit === undefined ? undefined : Number(v.limit);
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1)) throw new Error("--limit must be a whole number, 1 or more.");
  const change = v.reset || limit !== undefined;
  if (code && v.all) throw new Error("Use --couple or --all, not both.");
  if (change && !code && !v.all) throw new Error("Say which couples: --couple C01 or --all.");
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not set (.env.local).");

  const client = await new MongoClient(process.env.MONGODB_URI).connect();
  try {
    const db = client.db(process.env.MONGODB_DB || "talkitthrough");
    const couples = db.collection("couples");
    const which = code ? { code } : {};
    if (code && !(await couples.findOne(which))) throw new Error(`No such couple: ${code}`);
    if (change) {
      await couples.updateMany(which, {
        $set: { ...(v.reset && { sessionsCountFrom: new Date() }), ...(limit !== undefined && { sessionLimit: limit }) },
      });
    }
    for (const c of await couples.find(which).sort({ code: 1 }).toArray()) {
      const used = await db.collection("sessions").countDocuments(countedSessions(c._id, c.sessionsCountFrom));
      console.log(`${c.code}: ${used} of ${c.sessionLimit ?? MAX_SESSIONS} sessions used`);
    }
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
