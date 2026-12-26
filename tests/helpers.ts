// Shared helpers for integration tests that run against a live server.
import { MongoClient, ObjectId, type Db } from "mongodb";
import { hashPassword } from "../lib/password.ts";

export const BASE = process.env.BASE_URL ?? "http://localhost:3000";
export const PASSWORD = "test-pass-1234-x";

/** A tiny cookie jar: one per simulated phone. */
export class Device {
  cookie = "";
  async req(path: string, init: RequestInit = {}) {
    const res = await fetch(BASE + path, {
      redirect: "manual",
      ...init,
      headers: { "Content-Type": "application/json", ...(this.cookie && { Cookie: this.cookie }), ...init.headers },
    });
    for (const c of res.headers.getSetCookie()) {
      const pair = c.split(";")[0];
      if (pair.startsWith("tit_session=")) this.cookie = pair.endsWith("=") ? "" : pair;
    }
    return res;
  }
  post(path: string, body?: unknown) {
    return this.req(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
  }
  async login(username: string) {
    const res = await this.post("/api/auth/login", { username, password: PASSWORD });
    if (res.status !== 200) throw new Error(`login ${username} failed: ${res.status}`);
    return this;
  }
}

export async function connect(): Promise<{ client: MongoClient; db: Db }> {
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  return { client, db: client.db(process.env.MONGODB_DB || "talkitthrough") };
}

/** Creates couples (e.g. ["C995"]) with consented users cNNN-a / cNNN-b. */
export async function createCouples(db: Db, codes: string[]) {
  await removeCouples(db, codes);
  const hash = await hashPassword(PASSWORD);
  const settings = { outputLanguage: "mixed", tone: "friend", notifications: "low" };
  const now = new Date();
  for (const code of codes) {
    const coupleId = new ObjectId();
    await db.collection("couples").insertOne({ _id: coupleId, code, createdAt: now });
    for (const role of ["A", "B"] as const) {
      await db.collection("users").insertOne({
        username: `${code.toLowerCase()}-${role.toLowerCase()}`,
        passwordHash: hash, coupleId, role, settings, consentedAt: now, createdAt: now,
        displayLabel: `${code}${role}`,
      });
    }
  }
}

export async function removeCouples(db: Db, codes: string[]) {
  const couples = await db.collection("couples").find({ code: { $in: codes } }).toArray();
  const coupleIds = couples.map((c) => c._id);
  const users = await db.collection("users").find({ coupleId: { $in: coupleIds } }).toArray();
  const userIds = users.map((u) => u._id);
  const sessionIds = (await db.collection("sessions").find({ coupleId: { $in: coupleIds } }).toArray()).map((x) => x._id);
  for (const c of ["privateEntries", "privateSummaries", "sharedViews", "optionSets", "plans", "ideaOverlaps", "events", "surveys"]) {
    await db.collection(c).deleteMany({ sessionId: { $in: sessionIds } });
  }
  await db.collection("sessions").deleteMany({ coupleId: { $in: coupleIds } });
  await db.collection("events").deleteMany({ coupleCode: { $in: codes } }); // events without a session (settings, login)
  await db.collection("authSessions").deleteMany({ userId: { $in: userIds } });
  await db.collection("aboutMe").deleteMany({ userId: { $in: userIds } });
  await db.collection("presence").deleteMany({ _id: { $in: userIds } });
  await db.collection("loginAttempts").deleteMany({ username: { $in: users.map((u) => u.username) } });
  await db.collection("users").deleteMany({ coupleId: { $in: coupleIds } });
  await db.collection("couples").deleteMany({ code: { $in: codes } });
}

/** Answers questions `from`..`to` of a clarifying round, in order (text null = skip). */
export async function answerRound(d: Device, id: string, text: string | null = null, from = 0, to = 2): Promise<Response> {
  let res!: Response;
  for (let index = from; index <= to; index++) res = await d.post(`/api/session/${id}/action`, { type: "answer", index, text });
  return res;
}

/** Polls `get` until `ok(value)` (AI work runs after the response, so results arrive a little later). */
export async function waitFor<T>(get: () => Promise<T>, ok: (v: T) => boolean, what: string, ms = 20_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await get();
    if (ok(v)) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}: ${JSON.stringify(v).slice(0, 400)}`);
    await new Promise((r) => setTimeout(r, 300));
  }
}

