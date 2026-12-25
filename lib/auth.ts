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
  username: string;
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
export const USERNAME_RE = /^c\d{1,3}-?[ab]$/; // c1a, or c81-a for older accounts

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

export type LoginResult =
  | { status: "ok"; token: string; user: UserDoc }
  | { status: "invalid" }
  | { status: "locked" };

let dummyHash: Promise<string> | undefined;

/** Checks credentials with lockout. Unknown usernames are tracked the same
 *  way as real ones so responses don't reveal which accounts exist. */
export async function attemptLogin(
  rawUsername: string,
  password: string,
  userAgent: string,
  previousToken?: string,
): Promise<LoginResult> {
  const username = rawUsername.trim().toLowerCase();
  if (!USERNAME_RE.test(username)) return { status: "invalid" };

  const attempts = await getCollection<LoginAttemptDoc>("loginAttempts");
  const now = new Date();
  const existing = await attempts.findOne({ username });
  if (existing?.lockedUntil && existing.lockedUntil > now) return { status: "locked" };

  const users = await getCollection<UserDoc>("users");
  const user = await users.findOne({ username });
  // Always run bcrypt so a missing user takes as long as a wrong password.
  dummyHash ??= hashPassword(randomBytes(16).toString("hex"));
  const ok = await verifyPassword(password, user?.passwordHash ?? (await dummyHash));

  if (!user || !ok) {
    const doc = await attempts.findOneAndUpdate(
      { username },
      { $inc: { failedCount: 1 }, $unset: { lockedUntil: "" } },
      { upsert: true, returnDocument: "after" },
    );
    if (doc && doc.failedCount >= MAX_FAILED) {
      await attempts.updateOne(
        { username },
        { $set: { failedCount: 0, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60_000) } },
      );
      return { status: "locked" };
    }
    return { status: "invalid" };
  }

  await attempts.deleteOne({ username });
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

/** First-login setup (§6.1.9): saves the name and the new password's hash on the same
 *  account, then signs it out everywhere. False if it was already done. */
export async function finishSetup(user: UserDoc, name: string, password: string): Promise<boolean> {
  const passwordHash = await hashPassword(password);
  const r = await (await getCollection<UserDoc>("users")).updateOne(
    // The old hash too: a researcher's --reset meanwhile must win.
    { _id: user._id, mustSetup: true, passwordHash: user.passwordHash },
    { $set: { displayLabel: name, passwordHash }, $unset: { mustSetup: "" } },
  );
  if (!r.modifiedCount) return false;
  await (await getCollection<AuthSessionDoc>("authSessions")).deleteMany({ userId: user._id });
  return true;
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
