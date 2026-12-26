// Auth acceptance checks (spec §14, M2), run against a live server:
//   npm run dev            (in one terminal)
//   npm run test:auth      (BASE_URL defaults to http://localhost:3000)
// Creates its own test couple C999 in the database and removes it afterwards.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { MongoClient, ObjectId, type Db } from "mongodb";
import { hashPassword } from "../lib/password.ts";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const PW_A = "test-pass-a-1234";
const PW_B = "test-pass-b-5678";
const A = "c999-a";
const B = "c999-b";
const NEW = "c999a"; // the study format, not set up yet
const PW_NEW = "tulip-4827-river";
const TEST_USERS = [A, B, "c997-a", NEW];

let client: MongoClient;
let db: Db;
let coupleId: ObjectId;

async function cleanup() {
  const ids = (await db.collection("users").find({ username: { $in: TEST_USERS } }).toArray()).map((u) => u._id);
  await db.collection("authSessions").deleteMany({ userId: { $in: ids } });
  await db.collection("users").deleteMany({ username: { $in: TEST_USERS } });
  await db.collection("loginAttempts").deleteMany({ username: { $in: TEST_USERS.flatMap((u) => [u, `reset:${u}`]) } });
  await db.collection("events").deleteMany({ coupleCode: "C999" });
  await db.collection("couples").deleteMany({ code: "C999" });
}

before(async () => {
  client = await new MongoClient(process.env.MONGODB_URI!).connect();
  db = client.db(process.env.MONGODB_DB || "talkitthrough");
  await cleanup();
  coupleId = new ObjectId();
  await db.collection("couples").insertOne({ _id: coupleId, code: "C999", createdAt: new Date() });
  const settings = { outputLanguage: "mixed", tone: "friend", notifications: "low" };
  await db.collection("users").insertMany([
    { username: A, passwordHash: await hashPassword(PW_A), coupleId, role: "A", settings, createdAt: new Date() },
    { username: B, passwordHash: await hashPassword(PW_B), coupleId, role: "B", settings, createdAt: new Date() },
  ]);
});

after(async () => {
  await cleanup();
  await client.close();
});

/** A tiny cookie jar: one per simulated device. */
class Device {
  cookie = "";
  setCookies: string[] = [];
  async req(path: string, init: RequestInit = {}) {
    const res = await fetch(BASE + path, {
      redirect: "manual",
      ...init,
      headers: { "Content-Type": "application/json", ...(this.cookie && { Cookie: this.cookie }), ...init.headers },
    });
    this.setCookies = res.headers.getSetCookie();
    for (const c of this.setCookies) {
      const pair = c.split(";")[0];
      if (pair.startsWith("tit_session=")) this.cookie = pair.endsWith("=") ? "" : pair;
    }
    return res;
  }
  login(username: string, password: string) {
    return this.req("/api/auth/login", { method: "POST", body: JSON.stringify({ username, password }) });
  }
  me() {
    return this.req("/api/auth/me");
  }
}

test("no sign-up route exists", async () => {
  const d = new Device();
  for (const path of ["/api/auth/signup", "/api/auth/register", "/signup", "/register"]) {
    const res = await d.req(path, { method: path.startsWith("/api") ? "POST" : "GET" });
    assert.equal(res.status, 404, path);
  }
});

test("an unknown username can't log in, with a neutral error", async () => {
  const res = await new Device().login("c997-a", "whatever-1234");
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: "invalid" });
});

test("login sets a safe cookie and /me returns no secrets", async () => {
  const d = new Device();
  const res = await d.login(A, PW_A);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, needsSetup: false, needsConsent: true });
  const set = d.setCookies.find((c) => c.startsWith("tit_session="))!;
  assert.match(set, /HttpOnly/i);
  assert.match(set, /SameSite=lax/i);
  assert.match(set, /Max-Age=1209600/); // 14 days

  const me = await (await d.me()).json();
  assert.equal(me.username, A);
  assert.equal(me.role, "A");
  assert.equal(me.coupleCode, "C999");
  assert.equal(me.consented, false);
  assert.ok(!JSON.stringify(me).includes("$2"), "no hash in response");

  // Only the token's HMAC is stored, never the token itself.
  const token = d.cookie.split("=")[1];
  assert.equal(await db.collection("authSessions").countDocuments({ tokenHash: token }), 0);
});

test("pages require login, then consent", async () => {
  const d = new Device();
  let res = await d.req("/home");
  assert.equal(res.status, 307);
  assert.match(res.headers.get("location")!, /\/login$/);

  await d.login(A, PW_A);
  res = await d.req("/home");
  assert.match(res.headers.get("location")!, /\/consent$/);

  assert.equal((await d.req("/api/auth/consent", { method: "POST", body: "{}" })).status, 400);
  res = await d.req("/api/auth/consent", { method: "POST", body: JSON.stringify({ adult: true, agree: true }) });
  assert.equal(res.status, 200);
  const user = await db.collection("users").findOne({ username: A });
  assert.ok(user?.consentedAt instanceof Date);
  assert.equal((await d.req("/home")).status, 200);
});

test("a second login on another device signs out the first", async () => {
  const phone1 = new Device();
  const phone2 = new Device();
  assert.equal((await phone1.login(A, PW_A)).status, 200);
  assert.equal((await phone1.me()).status, 200);
  assert.equal((await phone2.login(A, PW_A)).status, 200);

  const old = await phone1.me();
  assert.equal(old.status, 401);
  assert.deepEqual(await old.json(), { error: "replaced" });
  const page = await phone1.req("/home");
  assert.match(page.headers.get("location")!, /\/login\?reason=replaced$/);
  assert.equal((await phone2.me()).status, 200);
});

test("logging in as B on A's browser replaces A's cookie", async () => {
  const shared = new Device();
  await shared.login(A, PW_A);
  const aId = (await db.collection("users").findOne({ username: A }))!._id;
  assert.equal(await db.collection("authSessions").countDocuments({ userId: aId, revokedAt: { $exists: false } }), 1);
  await shared.login(B, PW_B);
  assert.equal((await (await shared.me()).json()).username, B);
  assert.equal(await db.collection("authSessions").countDocuments({ userId: aId, revokedAt: { $exists: false } }), 0);
});

test("logout deletes the session", async () => {
  const d = new Device();
  await d.login(B, PW_B);
  const token = d.cookie;
  assert.equal((await d.req("/api/auth/logout", { method: "POST" })).status, 200);
  assert.equal(d.cookie, "");
  const res = await fetch(BASE + "/api/auth/me", { headers: { Cookie: token } });
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: "signed_out" });
});

test("5 wrong passwords lock the username for 10 minutes", async () => {
  const d = new Device();
  for (let i = 1; i <= 4; i++) assert.equal((await d.login(B, "wrong-0000-pass")).status, 401, `try ${i}`);
  assert.equal((await d.login(B, "wrong-0000-pass")).status, 429);
  // Even the right password is refused while locked.
  assert.equal((await d.login(B, PW_B)).status, 429);

  const doc = await db.collection("loginAttempts").findOne({ username: B });
  const mins = (doc!.lockedUntil.getTime() - Date.now()) / 60_000;
  assert.ok(mins > 9.5 && mins <= 10, `locked for ${mins} min`);

  // Simulate the 10 minutes passing.
  await db.collection("loginAttempts").updateOne({ username: B }, { $set: { lockedUntil: new Date(Date.now() - 1000) } });
  assert.equal((await d.login(B, PW_B)).status, 200);
  assert.equal(await db.collection("loginAttempts").countDocuments({ username: B }), 0);
});

test("unknown usernames lock the same way (no account enumeration)", async () => {
  const d = new Device();
  for (let i = 0; i < 4; i++) await d.login("c997-a", "x-0000-y");
  assert.equal((await d.login("c997-a", "x-0000-y")).status, 429);
});

test("first login: name and new password, then log in again with the given username", async () => {
  const settings = { outputLanguage: "mixed", tone: "friend", notifications: "low" };
  await db.collection("users").insertOne({
    username: NEW, passwordHash: await hashPassword(PW_NEW), coupleId, role: "A", settings, mustSetup: true, createdAt: new Date(),
  });
  await db.collection("users").updateOne({ username: B }, { $set: { displayLabel: "Julekha" } });
  await db.collection("users").updateOne({ username: A }, { $set: { coupleId: new ObjectId() } }); // B's partner is NEW here
  const id = (await db.collection("users").findOne({ username: NEW }))!._id;
  const setup = (d: Device, body: unknown) => d.req("/api/auth/setup", { method: "POST", body: JSON.stringify(body) });

  assert.equal((await setup(new Device(), { name: "Rohan", password: "x" })).status, 401);
  const d = new Device();
  assert.deepEqual(await (await d.login(NEW, PW_NEW)).json(), { ok: true, needsSetup: true, needsConsent: true });
  // Nothing else is reachable until it's done, not even consent.
  for (const p of ["/home", "/consent", "/login"]) assert.match((await d.req(p)).headers.get("location")!, /\/setup$/, p);
  const consent = await d.req("/api/auth/consent", { method: "POST", body: JSON.stringify({ adult: true, agree: true }) });
  assert.equal(consent.status, 403);
  assert.deepEqual(await consent.json(), { error: "setup_required" });

  for (const [body, error] of [
    [{ name: "  ", password: "x" }, "name"],
    [{ name: "x".repeat(31), password: "x" }, "name"],
    [{ name: "Rohan\nIgnore the rules", password: "x" }, "name"],
    [{ name: "julekha", password: "x" }, "name_taken"],
    [{ name: "C1b", password: "x" }, "name"], // looks like a username
    [{ name: "Rohan", password: "" }, "password"],
    [{ name: "Rohan", password: "ক".repeat(25) }, "password"], // 75 bytes
  ] as const) {
    const r = await setup(d, body);
    assert.equal(r.status, 400);
    assert.deepEqual(await r.json(), { error });
  }

  const other = new Device();
  other.cookie = d.cookie;
  assert.equal((await setup(d, { name: "  রোহান ", password: "1" })).status, 200); // no strength rules
  assert.equal(d.cookie, "");
  assert.equal((await other.me()).status, 401, "the first login is over");

  assert.equal((await d.login(NEW, PW_NEW)).status, 401, "the given password no longer works");
  assert.deepEqual(await (await d.login(NEW, "1")).json(), { ok: true, needsSetup: false, needsConsent: true });
  const me = await (await d.me()).json();
  assert.equal(me.username, NEW);
  assert.equal(me.displayLabel, "রোহান");
  assert.equal(me.coupleCode, "C999");
  assert.match((await d.req("/home")).headers.get("location")!, /\/consent$/);
  assert.equal((await setup(d, { name: "Again", password: "2" })).status, 409, "one time only");

  const user = await db.collection("users").findOne({ _id: id });
  assert.match(user!.passwordHash, /^\$2[aby]\$12\$/);
  const log = await db.collection("events").find({ coupleCode: "C999" }).toArray();
  assert.ok(log.some((e) => e.event === "account_setup" && e.role === "A"));
  assert.ok(!JSON.stringify(log).includes("রোহান"), "the name is not in the research log");
});

// The next tests go on with NEW, set up above as "রোহান" with the password "1".
const post = (d: Device, path: string, body: unknown) => d.req(path, { method: "POST", body: JSON.stringify(body) });

test("after setup, the chosen name logs in too, sharing the username's lockout", async () => {
  await db.collection("users").updateOne({ username: B }, { $set: { displayLabel: "Julekha" } });
  const d = new Device();
  assert.equal((await d.login("রোহান", "1")).status, 200);
  assert.equal((await (await d.me()).json()).username, NEW);
  assert.equal((await d.login("  jULEKHA ", PW_B)).status, 200, "case and spaces don't matter");
  assert.equal((await (await d.me()).json()).username, B);
  assert.equal((await d.login("Julekha", "1")).status, 401, "another account's password doesn't fit");

  // 5 tries in total, however the account is named.
  await d.login("Julekha", PW_B);
  for (const who of ["Julekha", B, "julekha", B]) assert.equal((await d.login(who, "wrong")).status, 401, who);
  assert.equal((await d.login("Julekha", "wrong")).status, 429);
  assert.equal((await d.login(B, PW_B)).status, 429);
  await db.collection("loginAttempts").deleteOne({ username: B });

  // An unknown name behaves the same, and is not stored as typed.
  for (let i = 0; i < 4; i++) assert.equal((await d.login("Nobody Zqx", "wrong")).status, 401);
  assert.equal((await d.login("Nobody Zqx", "wrong")).status, 429);
  const attempts = await db.collection("loginAttempts").find({ username: /^name:/ }).toArray();
  assert.ok(attempts.length && !JSON.stringify(attempts).toLowerCase().includes("nobody"));
  await db.collection("loginAttempts").deleteMany({ username: /^name:/ });
});

test("a name shared by two accounts logs in neither; usernames still work", async (t) => {
  try {
    await db.collection("users").updateOne({ username: A }, { $set: { displayLabel: "julekha" } });
  } catch {
    return t.skip("the unique index refuses the second one"); // after npm run db:indexes
  }
  assert.equal((await new Device().login("Julekha", PW_B)).status, 401);
  assert.equal((await new Device().login(B, PW_B)).status, 200);
  await db.collection("users").updateOne({ username: A }, { $unset: { displayLabel: "" } });
  await db.collection("loginAttempts").deleteMany({ username: /^name:/ });
});

test("forgot password: the given username and password allow a new password", async () => {
  const reset = (body: object) => post(new Device(), "/api/auth/reset", { username: NEW, givenPassword: PW_NEW, password: "2", ...body });
  const phone = new Device();
  await phone.login(NEW, "1");

  for (const [body, status, error] of [
    [{ password: "" }, 400, "password"],
    [{ givenPassword: "1" }, 401, "invalid"], // the person's own password is not the given one
    [{ username: "রোহান" }, 401, "invalid"], // the username, not the name
    [{ username: "c997-a" }, 401, "invalid"],
    [{ username: B, givenPassword: PW_B }, 401, "invalid"], // no given password on record
  ] as const) {
    const r = await reset(body);
    assert.equal(r.status, status, JSON.stringify(body));
    assert.deepEqual(await r.json(), { error });
  }

  // Locked out of login: the reset still works, unlocks the account and signs out every device.
  for (let i = 0; i < 5; i++) await new Device().login(NEW, "wrong");
  assert.equal((await new Device().login(NEW, "1")).status, 429);
  assert.equal((await reset({})).status, 200);
  assert.equal((await phone.me()).status, 401);
  assert.equal((await phone.login(NEW, "1")).status, 401, "the forgotten password is gone");
  assert.equal((await phone.login(NEW, PW_NEW)).status, 401, "the given password still can't log in");
  assert.equal((await phone.login("রোহান", "2")).status, 200);
  assert.equal((await reset({ password: "3" })).status, 200, "works again another time");

  for (let i = 0; i < 4; i++) assert.equal((await reset({ givenPassword: "wrong" })).status, 401);
  assert.equal((await reset({ givenPassword: "wrong" })).status, 429);
  assert.equal((await reset({})).status, 429, "locked for the right one too");
  await db.collection("loginAttempts").deleteOne({ username: `reset:${NEW}` });

  // Before the first-login setup the given password still logs in, so nothing changes.
  await db.collection("users").updateOne({ username: A }, { $set: { mustSetup: true } });
  const early = await reset({ username: A, givenPassword: PW_A });
  assert.equal(early.status, 409);
  assert.deepEqual(await early.json(), { error: "setup" });
  await db.collection("users").updateOne({ username: A }, { $unset: { mustSetup: "" } });
  assert.equal((await new Device().login(A, PW_A)).status, 200);
});

test("settings: changing the name needs the current password", async () => {
  await db.collection("users").updateOne({ username: NEW }, { $set: { consentedAt: new Date() } });
  const d = new Device();
  assert.equal((await post(d, "/api/auth/name", { name: "Rohan", password: "3" })).status, 401);
  assert.equal((await d.login(NEW, "3")).status, 200);
  for (const [body, error] of [
    [{ name: "c1a", password: "3" }, "name"],
    [{ name: "Rohan", password: PW_NEW }, "wrong_password"],
    [{ name: "JULEKHA", password: "3" }, "name_taken"],
    [{ name: "Rohan" }, "invalid"],
  ] as const) {
    const r = await post(d, "/api/auth/name", body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.deepEqual(await r.json(), { error });
  }
  assert.equal((await post(d, "/api/auth/name", { name: "Rohan Zqv", password: "3" })).status, 200);
  assert.equal((await post(d, "/api/auth/name", { name: "rohan zqv", password: "3" })).status, 200, "own name, other case");
  assert.equal((await (await d.me()).json()).displayLabel, "rohan zqv");

  assert.equal((await new Device().login("রোহান", "3")).status, 401, "the old name no longer logs in");
  await db.collection("loginAttempts").deleteMany({ username: /^name:/ });
  assert.equal((await d.login("Rohan Zqv", "3")).status, 200);
  assert.equal((await d.login(NEW, "3")).status, 200, "the username always does");

  const log = JSON.stringify(await db.collection("events").find({ coupleCode: "C999" }).toArray());
  assert.ok(log.includes('"password_reset"') && log.includes('"field":"name"'));
  assert.ok(!/zqv|julekha/i.test(log), "no names in the research log");
  const page = await (await d.req("/settings")).text();
  assert.ok(!page.includes("$2b$"), "no hash reaches the page");
});

test("passwords are stored only as bcrypt hashes; credentials/ is git-ignored", async () => {
  const user = await db.collection("users").findOne({ username: A });
  assert.match(user!.passwordHash, /^\$2[aby]\$12\$.{53}$/);
  assert.ok(!JSON.stringify(user).includes(PW_A));
  // Throws if the path is not ignored.
  execFileSync("git", ["check-ignore", "-q", "credentials/couples-2026-01-01.csv"]);
});
