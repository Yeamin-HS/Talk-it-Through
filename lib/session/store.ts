// Session persistence (spec §7, §7.4). Server-only.
// Every change is a conditional update on the current state and bumps
// `version` (clients poll /state). Rules that depend on time or on both
// partners (30-min timeout, auto-start, auto-advance, offline auto-pause,
// resume) are applied by refresh() on every read and after every action.
import { MongoServerError, ObjectId } from "mongodb";
import { getCollection } from "@/lib/db";
import type { Role, UserDoc } from "@/lib/auth";
import {
  AUTO_ADVANCE,
  AUTO_PAUSE_MS,
  HIGH_TENSION,
  canTransition,
  WAIT_TIMEOUT_MS,
  checkTransition,
  isActive,
  type CancelReason,
  type MachineParticipant,
  type PauseKind,
  type SessionState,
  type TopicType,
} from "./machine";

export interface Participant extends MachineParticipant {
  userId: ObjectId;
  role: Role;
  lastSeenAt?: Date; // in-session heartbeat
}

export interface PauseInfo {
  by: ObjectId; // who paused / left / went offline
  kind: PauseKind;
  at: Date;
}

export interface SessionDoc {
  _id: ObjectId;
  coupleId: ObjectId;
  topicType: TopicType;
  state: SessionState;
  prevState?: SessionState;
  version: number;
  startedBy: ObjectId;
  noteToPartner?: string; // DR7; content: removed on cancel
  participants: Participant[];
  open?: true; // set while not closed/cancelled; unique per couple (index)
  cancelReason?: CancelReason;
  pause?: PauseInfo; // set while state = paused
  planSkipped?: boolean;
  wrapUpAt?: Date;
  createdAt: Date;
  startedAt?: Date;
  closedAt?: Date;
}

const sessions = () => getCollection<SessionDoc>("sessions");

export async function getSession(id: ObjectId): Promise<SessionDoc | null> {
  return (await sessions()).findOne({ _id: id });
}

/** Moves `from → to` if the state is still `from`. Bumps version. */
async function move(s: SessionDoc, to: SessionState, set: Record<string, unknown> = {}, unset: Record<string, ""> = {}) {
  return (await sessions()).findOneAndUpdate(
    { _id: s._id, state: s.state },
    { $set: { state: to, ...set }, $inc: { version: 1 }, ...(Object.keys(unset).length && { $unset: unset }) },
    { returnDocument: "after" },
  );
}

/** active → paused. Remembers where to come back to and clears "I'm ready". */
async function pauseSession(s: SessionDoc, by: ObjectId, kind: PauseKind) {
  if (!checkTransition(s, "paused").ok) return null;
  const clearReady = Object.fromEntries(s.participants.map((_, i) => [`participants.${i}.readyAt`, ""] as const));
  return move(s, "paused", { prevState: s.state, pause: { by, kind, at: new Date() } }, clearReady);
}

/** Applies every rule that depends on time or on both partners. Safe to call often. */
export async function refresh(s: SessionDoc): Promise<SessionDoc> {
  const now = Date.now();
  let cur = s;
  for (let i = 0; i < 4; i++) {
    const next = await step(cur, now);
    if (!next) return cur;
    cur = next;
  }
  return cur;
}

/** One rule application; null when nothing applies. */
async function step(s: SessionDoc, now: number): Promise<SessionDoc | null> {
  const reread = async () => (await getSession(s._id)) ?? s;

  if (s.state === "waiting") {
    if (now - s.createdAt.getTime() >= WAIT_TIMEOUT_MS) return (await cancelIfWaiting(s._id, "timeout")) ?? reread();
    if (checkTransition(s, "check_in", now).ok) return (await move(s, "check_in", { startedAt: new Date() })) ?? reread();
    return null;
  }

  if (s.state === "paused" && s.prevState && checkTransition(s, s.prevState, now).ok) {
    const clearReady = Object.fromEntries(s.participants.map((_, i) => [`participants.${i}.readyAt`, ""] as const));
    return (await move(s, s.prevState, {}, { prevState: "", pause: "", ...clearReady })) ?? reread();
  }

  if (isActive(s.state)) {
    // §7.2: a partner absent for 2 minutes mid-session → paused.
    const gone = s.participants.find((p) => !p.lastSeenAt || now - p.lastSeenAt.getTime() >= AUTO_PAUSE_MS);
    if (gone) return (await pauseSession(s, gone.userId, "offline")) ?? reread();

    for (const [from, to] of AUTO_ADVANCE) {
      if (s.state === from && checkTransition(s, to, now).ok) return (await move(s, to)) ?? reread();
    }
  }
  return null;
}

/** The couple's open session (waiting or active), after refresh(). */
export async function findOpenSession(coupleId: ObjectId): Promise<SessionDoc | null> {
  const s = await (await sessions()).findOne({ coupleId, open: true });
  if (!s) return null;
  const fresh = await refresh(s);
  return fresh.open ? fresh : null;
}

export type StartResult = { status: "ok"; session: SessionDoc } | { status: "exists"; session: SessionDoc };

/** Starts a waiting session. Only one open session per couple (§7.1): a unique
 *  partial index on { coupleId } where open = true also stops races. */
export async function startSession(
  user: UserDoc,
  partner: { _id: ObjectId; role: Role },
  topicType: TopicType,
  note: string,
): Promise<StartResult> {
  const existing = await findOpenSession(user.coupleId);
  if (existing) return { status: "exists", session: existing };

  const now = new Date();
  const doc: SessionDoc = {
    _id: new ObjectId(),
    coupleId: user.coupleId,
    topicType,
    state: "waiting",
    version: 1,
    startedBy: user._id,
    ...(note && { noteToPartner: note }),
    participants: [
      { userId: user._id, role: user.role, joinedAt: now, lastSeenAt: now },
      { userId: partner._id, role: partner.role },
    ],
    open: true,
    createdAt: now,
  };
  try {
    await (await sessions()).insertOne(doc);
    return { status: "ok", session: doc };
  } catch (err) {
    if (err instanceof MongoServerError && err.code === 11000) {
      const other = await findOpenSession(user.coupleId);
      if (other) return { status: "exists", session: other };
    }
    throw err;
  }
}

/** In-session heartbeat (every 10 s). Doesn't bump version: presence is derived. */
export async function heartbeat(s: SessionDoc, userId: ObjectId): Promise<SessionDoc> {
  const now = new Date();
  await (await sessions()).updateOne(
    { _id: s._id, "participants.userId": userId },
    { $set: { "participants.$.lastSeenAt": now } },
  );
  return refresh((await getSession(s._id)) ?? s);
}

/** "Join now". Only while waiting; joining again is harmless. */
export async function join(s: SessionDoc, userId: ObjectId): Promise<SessionDoc> {
  if (s.state !== "waiting") return s;
  const now = new Date();
  await (await sessions()).updateOne(
    { _id: s._id, state: "waiting", participants: { $elemMatch: { userId, joinedAt: { $exists: false } } } },
    { $set: { "participants.$.joinedAt": now, "participants.$.lastSeenAt": now }, $inc: { version: 1 } },
  );
  await (await sessions()).updateOne(
    { _id: s._id, "participants.userId": userId },
    { $set: { "participants.$.lastSeenAt": now } },
  );
  return refresh((await getSession(s._id)) ?? s);
}

/** waiting → cancelled. Removes the note (no content kept, §8.3). */
async function cancelIfWaiting(id: ObjectId, reason: CancelReason): Promise<SessionDoc | null> {
  if (!canTransition("waiting", "cancelled")) return null;
  return (await sessions()).findOneAndUpdate(
    { _id: id, state: "waiting" },
    {
      $set: { state: "cancelled", cancelReason: reason, closedAt: new Date() },
      $unset: { open: "", noteToPartner: "" },
      $inc: { version: 1 },
    },
    { returnDocument: "after" },
  );
}

export type CancelResult = { status: "ok"; session: SessionDoc } | { status: "not_allowed" };

/** Cancel (by the starter) or Not now (by the partner), only while waiting. */
export async function cancel(
  s: SessionDoc,
  userId: ObjectId,
  reason: "cancel" | "not_now",
): Promise<CancelResult> {
  const isStarter = s.startedBy.equals(userId);
  if (s.state !== "waiting" || (reason === "cancel") !== isStarter) return { status: "not_allowed" };
  const done = await cancelIfWaiting(s._id, reason);
  return done ? { status: "ok", session: done } : { status: "not_allowed" };
}

// ---------- In-session actions (M4) ----------

export type ActionResult = { status: "ok"; session: SessionDoc } | { status: "not_allowed"; reason: string };

const idx = (s: SessionDoc, userId: ObjectId) => s.participants.findIndex((p) => p.userId.equals(userId));

/** Check-in rating (1–5), private to its author. With `cooldown`, also starts a
 *  2-minute shared pause (offered only for high tension, §7.3). */
export async function checkIn(s: SessionDoc, userId: ObjectId, rating: number, cooldown: boolean): Promise<ActionResult> {
  const i = idx(s, userId);
  if (s.state !== "check_in" || i < 0) return { status: "not_allowed", reason: "not_checking_in" };
  if (s.participants[i].checkIn) return { status: "not_allowed", reason: "already_checked_in" };
  if (cooldown && rating < HIGH_TENSION) return { status: "not_allowed", reason: "cooldown_needs_high_tension" };

  const updated = await (await sessions()).findOneAndUpdate(
    { _id: s._id, state: "check_in", [`participants.${i}.checkIn`]: { $exists: false } },
    { $set: { [`participants.${i}.checkIn`]: { rating, at: new Date() } }, $inc: { version: 1 } },
    { returnDocument: "after" },
  );
  if (!updated) return { status: "not_allowed", reason: "changed" };
  if (cooldown) {
    const paused = await pauseSession(updated, userId, "cooldown");
    if (paused) return { status: "ok", session: paused };
  }
  return { status: "ok", session: await refresh(updated) };
}

/** Pause (either partner, any active state, T3). */
export async function pause(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  if (!isActive(s.state)) return { status: "not_allowed", reason: "not_active" };
  const paused = await pauseSession(s, userId, "pause");
  return paused ? { status: "ok", session: paused } : { status: "not_allowed", reason: "changed" };
}

/** Leave (T3): the session moves to paused with a gentle note, not a hard end. */
export async function leave(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  if (isActive(s.state)) {
    const paused = await pauseSession(s, userId, "leave");
    return paused ? { status: "ok", session: paused } : { status: "not_allowed", reason: "changed" };
  }
  if (s.state === "paused") {
    const i = idx(s, userId);
    const updated = await (await sessions()).findOneAndUpdate(
      { _id: s._id, state: "paused" },
      { $set: { pause: { by: userId, kind: "leave", at: s.pause?.at ?? new Date() } }, $unset: { [`participants.${i}.readyAt`]: "" }, $inc: { version: 1 } },
      { returnDocument: "after" },
    );
    return updated ? { status: "ok", session: updated } : { status: "not_allowed", reason: "changed" };
  }
  return { status: "not_allowed", reason: "not_active" };
}

/** "I'm ready" while paused. Resumes when both are ready and present. */
export async function ready(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  const i = idx(s, userId);
  if (s.state !== "paused" || i < 0) return { status: "not_allowed", reason: "not_paused" };
  const now = new Date();
  const updated = await (await sessions()).findOneAndUpdate(
    { _id: s._id, state: "paused" },
    { $set: { [`participants.${i}.readyAt`]: now, [`participants.${i}.lastSeenAt`]: now }, $inc: { version: 1 } },
    { returnDocument: "after" },
  );
  if (!updated) return { status: "not_allowed", reason: "changed" };
  return { status: "ok", session: await refresh(updated) };
}
