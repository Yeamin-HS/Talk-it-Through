// Creates study couples and their two accounts (spec §6.3).
//   npm run seed:couples -- --count 7 [--start 1]
//   npm run seed:couples -- --reset c03-b
// Idempotent: existing usernames are skipped. Only bcrypt hashes go to the DB.
// New passwords are written to credentials/couples-<date>.csv (git-ignored),
// never printed to the terminal.
import { appendFile, mkdir, stat } from "node:fs/promises";
import { parseArgs } from "node:util";
import { MongoClient, ObjectId } from "mongodb";
import { generatePassword, hashPassword } from "../lib/password.ts";

// Keep in step with DEFAULT_SETTINGS in lib/auth.ts.
const DEFAULT_SETTINGS = { outputLanguage: "mixed", tone: "friend", notifications: "low" };
const USERNAME_RE = /^c\d{2,3}-[ab]$/;

type Row = { couple: string; username: string; password: string };

function usage(msg: string): never {
  console.error(`${msg}\nUsage: npm run seed:couples -- --count 7 [--start 1] | --reset c03-b`);
  process.exit(1);
}

async function writeCsv(rows: Row[]): Promise<string> {
  await mkdir("credentials", { recursive: true, mode: 0o700 });
  const path = `credentials/couples-${new Date().toISOString().slice(0, 10)}.csv`;
  const exists = await stat(path).then(() => true, () => false);
  const lines = rows.map((r) => `${r.couple},${r.username},${r.password}`);
  if (!exists) lines.unshift("couple,username,password");
  await appendFile(path, lines.join("\n") + "\n", { mode: 0o600 });
  return path;
}

async function main() {
  const { values } = parseArgs({
    options: {
      count: { type: "string" },
      start: { type: "string", default: "1" },
      reset: { type: "string" },
    },
  });
  const uri = process.env.MONGODB_URI;
  if (!uri) usage("MONGODB_URI is not set (.env.local).");

  const client = await new MongoClient(uri).connect();
  const db = client.db(process.env.MONGODB_DB || "talkitthrough");
  const couples = db.collection("couples");
  const users = db.collection("users");
  const rows: Row[] = [];

  try {
    if (values.reset) {
      const username = values.reset.trim().toLowerCase();
      if (!USERNAME_RE.test(username)) usage(`Not a study username: ${username}`);
      const user = await users.findOne({ username });
      if (!user) usage(`No such user: ${username}`);
      const password = generatePassword();
      await users.updateOne({ _id: user._id }, { $set: { passwordHash: await hashPassword(password) } });
      // Sign out every device and clear any lockout.
      await db.collection("authSessions").deleteMany({ userId: user._id });
      await db.collection("loginAttempts").deleteOne({ username });
      rows.push({ couple: username.slice(0, -2).toUpperCase(), username, password });
      console.log(`Reset password for ${username}.`);
    } else {
      const count = Number(values.count);
      const start = Number(values.start);
      if (!Number.isInteger(count) || count < 1 || count > 99) usage("--count must be 1-99.");
      if (!Number.isInteger(start) || start < 1 || start + count - 1 > 999) usage("--start out of range.");

      for (let n = start; n < start + count; n++) {
        const code = `C${String(n).padStart(2, "0")}`;
        const couple = await couples.findOneAndUpdate(
          { code },
          { $setOnInsert: { _id: new ObjectId(), code, createdAt: new Date() } },
          { upsert: true, returnDocument: "after" },
        );
        for (const role of ["A", "B"] as const) {
          const username = `${code.toLowerCase()}-${role.toLowerCase()}`;
          if (await users.findOne({ username }, { projection: { _id: 1 } })) {
            console.log(`${username}: exists, skipped`);
            continue;
          }
          const password = generatePassword();
          await users.insertOne({
            username,
            passwordHash: await hashPassword(password),
            coupleId: couple!._id,
            role,
            settings: DEFAULT_SETTINGS,
            createdAt: new Date(),
          });
          rows.push({ couple: code, username, password });
          console.log(`${username}: created`);
        }
      }
    }

    if (rows.length) {
      const path = await writeCsv(rows);
      console.log(`Wrote ${rows.length} credential(s) to ${path}. Never commit or share this file.`);
    } else {
      console.log("Nothing new to write.");
    }
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error("Seeding failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
