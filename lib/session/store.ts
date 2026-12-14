// Session persistence for the waiting room (spec §7.1, §7.4). Server-only.
// Every change is a conditional update on the current state and bumps
// `version` (clients poll /state). Time-based rules (30-min timeout, auto-start
// when both are present) are applied lazily by refresh() on every read.
import { MongoServerError, ObjectId } from "mongodb";
import { getCollection } from "@/lib/db";
import type { Role, UserDoc } from "@/lib/auth";
import { isPresent } from "@/lib/presence";
import {
  canTransition,
  WAIT_TIMEOUT_MS,
  type CancelReason,
  type SessionState,
  type TopicType,
} from "./machine";

export interface Participant {
  userId: ObjectId;
  role: Role;
  joinedAt?: Date;
  lastSeenAt?: Date; // in-session heartbeat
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
  createdAt: Date;
  startedAt?: Date;
  closedAt?: Date;
}

const sessions = () => getCollection<SessionDoc>("sessions");

export async function getSession(id: ObjectId): Promise<SessionDoc | null> {
  return (await sessions()).findOne({ _id: id });
}

/** Applies the 30-minute timeout and the auto-start rule. Safe to call often. */
export async function refresh(s: SessionDoc): Promise<SessionDoc> {
  if (s.state !== "waiting") return s;
  const now = Date.now();

  if (now - s.createdAt.getTime() >= WAIT_TIMEOUT_MS) {
    return (await cancelIfWaiting(s._id, "timeout")) ?? (await getSession(s._id)) ?? s;
  }

  const allHere = s.participants.every((p) => p.joinedAt && isPresent(p.lastSeenAt, now));
  if (allHere && canTransition("waiting", "check_in")) {
    const started = await (await sessions()).findOneAndUpdate(
      { _id: s._id, state: "waiting" },
      { $set: { state: "check_in", startedAt: new Date() }, $inc: { version: 1 } },
      { returnDocument: "after" },
    );
    return started ?? (await getSession(s._id)) ?? s;
  }
  return s;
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
