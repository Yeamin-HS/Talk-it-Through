// Creates study couples and their two accounts (spec §6.3).
//   npm run seed:couples -- --count 7 [--start 1]
//   npm run seed:couples -- --reset c3b
//   npm run seed:couples -- --backfill-given   (once: lets accounts set up before 2026-12-26 use /forgot)
// Couple C01 gets c1a and c1b. Each picks a name and a new password at first login
// (§6.1.9). Idempotent: a partner who already has an account is skipped. Only bcrypt hashes go to the DB.
// New passwords are written to credentials/couples-<date>.csv (git-ignored),
// never printed to the terminal.
import { appendFile, mkdir, readFile, readdir, stat } from "node:fs/promises";
import { parseArgs } from "node:util";
import { MongoClient, ObjectId } from "mongodb";
import { USERNAME_RE } from "../lib/account.ts";
import { generatePassword, hashPassword } from "../lib/password.ts";

// Keep in step with DEFAULT_SETTINGS in lib/auth.ts.
const DEFAULT_SETTINGS = { outputLanguage: "mixed", tone: "friend", notifications: "low" };

type Row = { couple: string; username: string; password: string };

function usage(msg: string): never {
  console.error(`${msg}\nUsage: npm run seed:couples -- --count 7 [--start 1] | --reset c3b | --backfill-given`);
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

/** The latest given password per username, from every credentials CSV. */
async function readGiven(): Promise<Map<string, string>> {
  const given = new Map<string, string>();
  const files = (await readdir("credentials")).filter((f) => /^couples-.*\.csv$/.test(f)).sort();
  for (const file of files) {
    for (const line of (await readFile(`credentials/${file}`, "utf8")).split(/\r?\n/).slice(1)) {
      const [, username, password] = line.split(",").map((x) => x.trim());
      if (username && password) given.set(username, password);
    }
  }
  return given;
}

async function main() {
  const { values } = parseArgs({
    options: {
      count: { type: "string" },
      start: { type: "string", default: "1" },
      reset: { type: "string" },
      "backfill-given": { type: "boolean" },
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
    if (values["backfill-given"]) {
      // Adds the given password's hash where it is missing. Changes no current password.
      for (const [username, password] of await readGiven()) {
        const r = await users.updateOne(
          { username, mustSetup: { $ne: true }, givenPasswordHash: { $exists: false } },
          { $set: { givenPasswordHash: await hashPassword(password) } },
        );
        if (r.modifiedCount) console.log(`${username}: can now use "Forgot password"`);
      }
    } else if (values.reset) {
      const username = values.reset.trim().toLowerCase();
      if (!USERNAME_RE.test(username)) usage(`Not a study username: ${username}`);
      const user = await users.findOne({ username });
      if (!user) usage(`No such user: ${username}`);
      const password = generatePassword();
      // It is also the new "given" password for /forgot (§6.1.10).
      const hash = await hashPassword(password);
      await users.updateOne({ _id: user._id }, { $set: { passwordHash: hash, givenPasswordHash: hash } });
      // Sign out every device and clear any lockout.
      await db.collection("authSessions").deleteMany({ userId: user._id });
      await db.collection("loginAttempts").deleteMany({ username: { $in: [username, `reset:${username}`] } });
      const couple = await couples.findOne({ _id: user.coupleId });
      rows.push({ couple: couple?.code ?? "", username, password });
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
          const username = `c${n}${role.toLowerCase()}`;
          // By couple and role, so older "c81-a" accounts never get a double.
          const existing = await users.findOne({ coupleId: couple!._id, role }, { projection: { username: 1 } });
          if (existing) {
            console.log(`${existing.username}: exists, skipped`);
            continue;
          }
          const password = generatePassword();
          await users.insertOne({
            username,
            passwordHash: await hashPassword(password),
            coupleId: couple!._id,
            role,
            settings: DEFAULT_SETTINGS,
            mustSetup: true,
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
