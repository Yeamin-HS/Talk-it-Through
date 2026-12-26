// Custom credential auth (spec §5.2, §6). Server-only: imports next/headers.
// - Passwords: bcrypt hashes only (lib/password.ts).
// - Sessions: a random token in an httpOnly cookie; only its HMAC is stored
//   in `authSessions`, so a database reader can't reuse a live cookie.
// - One active device per account: a new login revokes older sessions, which
//   are kept (marked revokedAt) so the old device can be told why.
import { createHmac, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCollection } from "@/lib/db";
import { USERNAME_RE, cleanName } from "@/lib/account";
import { hashPassword, verifyPassword } from "@/lib/password";

// ---------- Types (spec §6.4) ----------

export type Role = "A" | "B";

export interface UserSettings {
  outputLanguage: "mixed" | "english" | "bangla";
  tone: "friend" | "advisor";
  notifications: "low" | "off";
  rememberPast?: boolean; // "Remember past sessions" (screen 21); off by default (T5)
}

export interface CoupleDoc {
  _id: ObjectId;
  code: string; // "C01"
  createdAt: Date;
  studyStartAt?: Date;
  studyEndAt?: Date;
  sessionLimit?: number; // total sessions; default MAX_SESSIONS (lib/session/limit.ts)
  sessionsCountFrom?: Date; // last reset: only sessions started since then count
}

export interface UserDoc {
  _id: ObjectId;
  username: string; // "c1a" (study), "c81-a" (pilot)
  passwordHash: string;
  givenPasswordHash?: string; // the research team's password; only for /forgot (§6.1.10)
  coupleId: ObjectId;
  role: Role;
  displayLabel?: string;
  settings: UserSettings;
  consentedAt?: Date;
  mustSetup?: boolean; // first login: must pick a name and password (§6.1.9)
  createdAt: Date;
}

interface AuthSessionDoc {
  _id: ObjectId;
  tokenHash: string;
  userId: ObjectId;
  createdAt: Date;
  expiresAt: Date; // TTL index
  userAgent: string;
  revokedAt?: Date; // set when the same account logs in elsewhere
}

interface LoginAttemptDoc {
  _id: ObjectId;
  username: string; // or "reset:<username>" (/forgot), or "name:<hmac>" (a name nobody has)
  failedCount: number;
  lockedUntil?: Date;
}

export const DEFAULT_SETTINGS: UserSettings = {
  outputLanguage: "mixed",
  tone: "friend",
  notifications: "low", // DR10: low by default
};

// ---------- Constants ----------

export const SESSION_COOKIE = "tit_session";
const SESSION_DAYS = 14; // covers the study week (spec §6.1.7)
const MAX_FAILED = 5;
const LOCK_MINUTES = 10;
/** Names are compared ignoring case. Must match the unique index in scripts/create-indexes.ts. */
const NAME_COLLATION = { locale: "en", strength: 2 };

// ---------- Tokens ----------

function secret(): string {
  const s = process.env.SESSION_COOKIE_SECRET ?? "";
  if (s.length < 32) throw new Error("SESSION_COOKIE_SECRET must be at least 32 characters");
  return s;
}

function hashToken(token: string): string {
  return createHmac("sha256", secret()).update(token).digest("hex");
}

// ---------- Login ----------

type CheckResult = "ok" | "invalid" | "locked";

export type LoginResult =
  | { status: "ok"; token: string; user: UserDoc }
  | { status: "invalid" | "locked"; user: UserDoc | null }; // user: for the research log only

let dummyHash: Promise<string> | undefined;

/** Checks a password with lockout: MAX_FAILED wrong tries on `key` lock it. Pass no hash
 *  for an unknown account; it is tracked and timed the same way as a real one, so
 *  responses don't reveal which accounts exist. */
async function checkPassword(key: string, hash: string | undefined, password: string): Promise<CheckResult> {
  const attempts = await getCollection<LoginAttemptDoc>("loginAttempts");
  const now = new Date();
  const existing = await attempts.findOne({ username: key });
  if (existing?.lockedUntil && existing.lockedUntil > now) return "locked";

  // Always run bcrypt so a missing user takes as long as a wrong password.
  dummyHash ??= hashPassword(randomBytes(16).toString("hex"));
  const ok = await verifyPassword(password, hash ?? (await dummyHash));
  if (ok && hash) {
    await attempts.deleteOne({ username: key });
    return "ok";
  }
  const doc = await attempts.findOneAndUpdate(
    { username: key },
    { $inc: { failedCount: 1 }, $unset: { lockedUntil: "" } },
    { upsert: true, returnDocument: "after" },
  );
  if (!doc || doc.failedCount < MAX_FAILED) return "invalid";
  await attempts.updateOne(
    { username: key },
    { $set: { failedCount: 0, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60_000) } },
  );
  return "locked";
}

/** Logs in with the given username or the name the person chose (§6.1.9). */
export async function attemptLogin(
  login: string,
  password: string,
  userAgent: string,
  previousToken?: string,
): Promise<LoginResult> {
  const username = login.trim().toLowerCase();
  const users = await getCollection<UserDoc>("users");
  let user: UserDoc | null;
  let key: string;
  if (USERNAME_RE.test(username)) {
    user = await users.findOne({ username });
    key = username;
  } else {
    const name = cleanName(login);
    if (!name) return { status: "invalid", user: null };
    // Names are unique. If two accounts ever shared one, neither could use it to log in.
    const found = await users.find({ displayLabel: name }).collation(NAME_COLLATION).limit(2).toArray();
    user = found.length === 1 ? found[0] : null;
    // Same counter as the username, so an account never gets twice the tries. Unknown
    // names are kept only as an HMAC.
    key = user?.username ?? `name:${hashToken(name.toLowerCase())}`;
  }

  const status = await checkPassword(key, user?.passwordHash, password);
  if (status !== "ok" || !user) return { status: status === "locked" ? "locked" : "invalid", user };
  const token = await createAuthSession(user._id, userAgent, previousToken);
  return { status: "ok", token, user };
}

/** Starts a session and revokes the account's other sessions (single device).
 *  The session this browser held before (maybe another account) is deleted. */
async function createAuthSession(
  userId: ObjectId,
  userAgent: string,
  previousToken?: string,
): Promise<string> {
  const sessions = await getCollection<AuthSessionDoc>("authSessions");
  const now = new Date();
  if (previousToken) await sessions.deleteOne({ tokenHash: hashToken(previousToken) });
  await sessions.updateMany(
    { userId, revokedAt: { $exists: false } },
    { $set: { revokedAt: now } },
  );
  const token = randomBytes(32).toString("base64url");
  await sessions.insertOne({
    _id: new ObjectId(),
    tokenHash: hashToken(token),
    userId,
    createdAt: now,
    expiresAt: new Date(now.getTime() + SESSION_DAYS * 86_400_000),
    userAgent: userAgent.slice(0, 200),
  });
  return token;
}

export async function deleteAuthSession(token: string): Promise<void> {
  const sessions = await getCollection<AuthSessionDoc>("authSessions");
  await sessions.deleteOne({ tokenHash: hashToken(token) });
}

async function signOutEverywhere(userId: ObjectId): Promise<void> {
  await (await getCollection<AuthSessionDoc>("authSessions")).deleteMany({ userId });
}

/** Names are unique in the whole study, because people log in with them. */
async function nameTaken(user: UserDoc, name: string): Promise<boolean> {
  const users = await getCollection<UserDoc>("users");
  const other = await users.findOne(
    { displayLabel: name, _id: { $ne: user._id } },
    { collation: NAME_COLLATION, projection: { _id: 1 } },
  );
  return !!other;
}

/** Two people picking one name at the same moment: the unique index refuses the second. */
const isDuplicate = (err: unknown) => (err as { code?: number } | null)?.code === 11000;

/** First-login setup (§6.1.9): saves the name and the new password's hash on the same
 *  account, keeps the given password's hash for /forgot, then signs out everywhere. */
export async function finishSetup(user: UserDoc, name: string, password: string): Promise<"ok" | "done" | "name_taken"> {
  if (await nameTaken(user, name)) return "name_taken";
  const passwordHash = await hashPassword(password);
  try {
    const r = await (await getCollection<UserDoc>("users")).updateOne(
      // The old hash too: a researcher's --reset meanwhile must win.
      { _id: user._id, mustSetup: true, passwordHash: user.passwordHash },
      { $set: { displayLabel: name, passwordHash, givenPasswordHash: user.passwordHash }, $unset: { mustSetup: "" } },
    );
    if (!r.modifiedCount) return "done";
  } catch (err) {
    if (isDuplicate(err)) return "name_taken";
    throw err;
  }
  await signOutEverywhere(user._id);
  return "ok";
}

/** Forgotten password (§6.1.10): the given username and given password allow a new password.
 *  It has its own try counter, so someone just locked out of login can still use it. */
export async function resetPassword(
  rawUsername: string,
  givenPassword: string,
  password: string,
): Promise<{ status: CheckResult | "setup"; user: UserDoc | null }> {
  const username = rawUsername.trim().toLowerCase();
  if (!USERNAME_RE.test(username)) return { status: "invalid", user: null };
  const users = await getCollection<UserDoc>("users");
  const user = await users.findOne({ username });
  const givenHash = user?.mustSetup ? user.passwordHash : user?.givenPasswordHash;
  const status = await checkPassword(`reset:${username}`, givenHash, givenPassword);
  if (status !== "ok" || !user) return { status, user };
  if (user.mustSetup) return { status: "setup", user }; // the given password still logs in

  const r = await users.updateOne(
    { _id: user._id, givenPasswordHash: givenHash },
    { $set: { passwordHash: await hashPassword(password) } },
  );
  if (!r.matchedCount) return { status: "invalid", user }; // a --reset came in between
  await signOutEverywhere(user._id);
  await (await getCollection<LoginAttemptDoc>("loginAttempts")).deleteOne({ username });
  return { status: "ok", user };
}

/** Settings → Change name (§6.1.11): needs the person's current password. */
export async function changeName(user: UserDoc, name: string, password: string): Promise<CheckResult | "name_taken"> {
  const status = await checkPassword(user.username, user.passwordHash, password);
  if (status !== "ok") return status;
  if (await nameTaken(user, name)) return "name_taken";
  try {
    await (await getCollection<UserDoc>("users")).updateOne({ _id: user._id }, { $set: { displayLabel: name } });
  } catch (err) {
    if (isDuplicate(err)) return "name_taken";
    throw err;
  }
  return "ok";
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    // Secure on the deployed (HTTPS) site; plain http on local dev and LAN phones.
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  };
}

// ---------- Current user ----------

export type AuthState =
  | { status: "ok"; user: UserDoc }
  | { status: "none" } // no cookie, expired or logged out
  | { status: "replaced" }; // signed in on another device

export async function getAuth(): Promise<AuthState> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return { status: "none" };

  const sessions = await getCollection<AuthSessionDoc>("authSessions");
  const session = await sessions.findOne({ tokenHash: hashToken(token) });
  if (!session || session.expiresAt <= new Date()) return { status: "none" };
  if (session.revokedAt) return { status: "replaced" };

  const users = await getCollection<UserDoc>("users");
  const user = await users.findOne({ _id: session.userId });
  return user ? { status: "ok", user } : { status: "none" };
}

/** For API routes. Returns the user, or a JSON error response to return as-is.
 *  First-login setup (§6.1.9) and consent (§6.1.8) are required unless allowed here. */
export async function requireUser(
  opts: { allowUnconsented?: boolean; allowSetup?: boolean } = {},
): Promise<UserDoc | NextResponse> {
  const auth = await getAuth();
  if (auth.status !== "ok") {
    return NextResponse.json(
      { error: auth.status === "replaced" ? "replaced" : "signed_out" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (auth.user.mustSetup && !opts.allowSetup) {
    return NextResponse.json({ error: "setup_required" }, { status: 403 });
  }
  if (!auth.user.consentedAt && !opts.allowUnconsented) {
    return NextResponse.json({ error: "consent_required" }, { status: 403 });
  }
  return auth.user;
}

/** For pages. Redirects to /login, /setup or /consent when needed. */
export async function requirePageUser(
  opts: { allowUnconsented?: boolean; allowSetup?: boolean } = {},
): Promise<UserDoc> {
  const auth = await getAuth();
  if (auth.status === "replaced") redirect("/login?reason=replaced");
  if (auth.status !== "ok") redirect("/login");
  if (auth.user.mustSetup && !opts.allowSetup) redirect("/setup");
  if (!auth.user.consentedAt && !opts.allowUnconsented) redirect("/consent");
  return auth.user;
}

export async function getCoupleCode(coupleId: ObjectId): Promise<string> {
  const couples = await getCollection<CoupleDoc>("couples");
  return (await couples.findOne({ _id: coupleId }))?.code ?? "";
}

/** What one partner may see about the other: nickname (or username) and role.
 *  `id` is for server-side lookups only; don't send it to the browser. */
export async function getPartner(
  user: UserDoc,
): Promise<{ id: ObjectId; label: string; role: Role } | null> {
  const users = await getCollection<UserDoc>("users");
  const p = await users.findOne(
    { coupleId: user.coupleId, _id: { $ne: user._id } },
    { projection: { username: 1, displayLabel: 1, role: 1 } },
  );
  return p ? { id: p._id, label: p.displayLabel ?? p.username, role: p.role } : null;
}

/** The fields of a user that may be sent to that same user. Never the hash. */
export async function toMe(user: UserDoc) {
  return {
    username: user.username,
    role: user.role,
    coupleCode: await getCoupleCode(user.coupleId),
    displayLabel: user.displayLabel ?? null,
    settings: user.settings,
    consented: Boolean(user.consentedAt),
  };
}

// ---------- Couple isolation (spec §6.1.3) ----------

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;

/** Loads a session only if it belongs to the user's couple. Callers return
 *  notFound() on null, so other couples' session IDs aren't confirmed. */
export async function findSessionForUser(user: UserDoc, sessionId: string) {
  if (!OBJECT_ID_RE.test(sessionId)) return null;
  const sessions = await getCollection<{ _id: ObjectId; coupleId: ObjectId }>("sessions");
  return sessions.findOne({ _id: new ObjectId(sessionId), coupleId: user.coupleId });
}

export function notFound() {
  return NextResponse.json({ error: "not_found" }, { status: 404 });
}
