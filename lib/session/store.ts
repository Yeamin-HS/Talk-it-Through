// Session persistence (spec §7, §7.4). Server-only.
// Every change is a conditional update on the current state and bumps
// `version` (clients poll /state). Rules that depend on time or on both
// partners (30-min timeout, auto-start, auto-advance, offline auto-pause,
// resume) are applied by refresh() on every read and after every action.
import { MongoServerError, ObjectId } from "mongodb";
import { getCollection } from "@/lib/db";
import { getCoupleCode, type CoupleDoc, type Role, type UserDoc } from "@/lib/auth";
import { logEvent } from "@/lib/log/events";
import { screenText } from "@/lib/safety/keywords";
import { bothRememberPast } from "@/lib/settings";
import { merge3 } from "@/lib/merge";
import { MAX_SESSIONS, countedSessions } from "./limit";
import {
  addEntry, deleteMine, deleteSharedContent, deleteSharedView, editSummaryText, purgeSession, readIdeaOverlap, readPlan,
  setSummaryConfirmed, startPlan, writePlan,
} from "./content";
import {
  ACTIVE_STATES,
  AUTO_ADVANCE,
  AUTO_PAUSE_MS,
  CONTENT_TTL_MS,
  HIGH_TENSION,
  PLAN_MAX,
  WRAP_UP_TIMEOUT_MS,
  canTransition,
  WAIT_TIMEOUT_MS,
  checkTransition,
  isActive,
  isPlanMode,
  MORE_ROUNDS_MAX,
  questionsDone,
  type CancelReason,
  type Choice,
  type MachineParticipant,
  type PauseKind,
  type SaveChoice,
  type SessionState,
  type TopicType,
} from "./machine";

export interface Participant extends MachineParticipant {
  userId: ObjectId;
  role: Role;
  lastSeenAt?: Date; // in-session heartbeat
  // AI progress for this partner (no content; the content is in privateEntries / privateSummaries)
  questionCount?: number; // questions asked so far, follow-ups included; 0 = none needed
  answeredCount?: number; // questions answered or skipped
  summaryAt?: Date; // own summary ready to review
  rewriting?: boolean; // an "Explain to the AI" rewrite is pending
  // Safety and heat (M8, §8.7). Private to this partner; never in the other's view.
  checkDueAt?: Date; // set when an entry is submitted; entry_check clears it (lib/session/ai.ts)
  checkedUpTo?: Date; // entries up to this time have been checked
  heatAt?: Date; // high heat: suggest a pause to this partner only (DR5)
  // Wrap-up (M9). Choices, not content: the partner is told about them (§8.4, G18).
  saveChoice?: SaveChoice;
  deletedAt?: Date; // "Delete for me"
  surveyAt?: Date; // answered or skipped the micro-survey (the answers are in `surveys`, §11)
}

/** Shared "assistant needs a short break" state (spec §9.3). */
export interface AiBreak {
  since: Date;
  attempt: number;
  nextAt: Date;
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
  left?: { by: ObjectId; at: Date; keep: boolean }; // Leave ended the session (T3); keep = the leaver wants to keep it
  sharedAt?: Date; // the shared view exists (both confirmed, shared_view done)
  optionsAt?: Date; // the options exist (M7)
  suggestionAt?: Date; // the suggestion exists (M7)
  choice?: { by: ObjectId; kind: Choice; at: Date }; // who moved you both on, and how (shown to both)
  ai?: { lockUntil?: Date; brk?: AiBreak }; // the AI worker's lock and break (lib/session/ai.ts)
  safety?: { by: ObjectId; at: Date }; // whose entry stopped the session (shown to the writer only, §8.7)
  saved?: { at: Date; remember: boolean; forgotBy?: ObjectId }; // both chose to keep it (M9)
  deletedAt?: Date; // the saved content was deleted for both
  createdAt: Date;
  startedAt?: Date;
  closedAt?: Date;
}

const sessions = () => getCollection<SessionDoc>("sessions");

export async function getSession(id: ObjectId): Promise<SessionDoc | null> {
  return (await sessions()).findOne({ _id: id });
}

/** Moves `from → to` if the state is still `from`. Bumps version. Every state change of a
 *  live session goes through here (or cancel / safety stop), so each is logged once (§11). */
async function move(s: SessionDoc, to: SessionState, set: Record<string, unknown> = {}, unset: Record<string, ""> = {}) {
  if (to === "wrap_up" && !s.wrapUpAt) set = { wrapUpAt: new Date(), ...set }; // starts the 10-minute wrap-up clock
  const moved = await (await sessions()).findOneAndUpdate(
    { _id: s._id, state: s.state },
    { $set: { state: to, ...set }, $inc: { version: 1 }, ...(Object.keys(unset).length && { $unset: unset }) },
    { returnDocument: "after" },
  );
  if (moved) await logEvent("transition", ctxOf(s), { topic: s.topicType }, { from: s.state, to });
  return moved;
}

/** active → paused. Remembers where to come back to and clears "I'm ready". */
export async function pauseSession(s: SessionDoc, by: ObjectId, kind: PauseKind) {
  if (s.left || !checkTransition(s, "paused").ok) return null; // a partner left: nothing to wait for
  const clearReady = Object.fromEntries(s.participants.map((_, i) => [`participants.${i}.readyAt`, ""] as const));
  const paused = await move(s, "paused", { prevState: s.state, pause: { by, kind, at: new Date() } }, clearReady);
  if (paused) await logEvent("pause", ctxOf(s, by), { kind, during: s.state }); // kind: pause | cooldown | leave | offline | assistant
  return paused;
}

/** Logs a partner's action once it went through (§11: counts, never content). */
async function logged(r: ActionResult, s: SessionDoc, userId: ObjectId, event: string, meta: Record<string, unknown> = {}) {
  if (r.status === "ok") await logEvent(event, ctxOf(s, userId), meta);
  return r;
}

const ctxOf = (s: SessionDoc, userId?: ObjectId) => ({
  sessionId: s._id,
  coupleId: s.coupleId,
  role: userId ? s.participants.find((p) => p.userId.equals(userId))?.role : undefined,
});

/** → closed (from wrap_up, or paused). Keeps the shared view and plan only if both chose
 *  to save (or both chose to remember); everything else is deleted now (§8.3, DR6). */
async function closeSession(s: SessionDoc, extra: Record<string, unknown> = {}): Promise<SessionDoc | null> {
  const ps = s.participants;
  const wrapUp = s.state === "wrap_up" || s.prevState === "wrap_up";
  const keeps = (p: Participant) => (p.saveChoice === "save" || p.saveChoice === "remember") && !p.deletedAt && !p.deleteBoth;
  const keep = wrapUp && ps.length === 2 && ps.every(keeps);
  const remember = keep && ps.every((p) => p.saveChoice === "remember");
  const deleted = ps.length === 2 && ps.every((p) => p.deleteBoth);
  const at = new Date();
  const closed = await move(
    s,
    "closed",
    { closedAt: at, ...(keep && { saved: { at, remember } }), ...(deleted && { deletedAt: at }), ...extra },
    { open: "", noteToPartner: "", pause: "", prevState: "" },
  );
  if (!closed) return null;
  await purgeSession(s._id, keep);
  await logEvent("session_closed", ctxOf(s), { saved: keep ? (remember ? "remember" : "save") : "none" }, { from: s.state, to: "closed" });
  return closed;
}

/** → safety_stop (T6, §8.7): joint features stop for both, the content is deleted, and
 *  only the writer is shown help. The reason is never stored or shown. */
export async function safetyStop(s: SessionDoc, by: ObjectId, source: "ai" | "keywords"): Promise<SessionDoc | null> {
  const now = new Date();
  const stopped = await (await sessions()).findOneAndUpdate(
    { _id: s._id, state: { $in: [...ACTIVE_STATES, "paused"] } },
    {
      $set: { state: "safety_stop", safety: { by, at: now }, closedAt: now },
      $unset: { open: "", noteToPartner: "", pause: "", prevState: "" },
      $inc: { version: 1 },
    },
    { returnDocument: "after" },
  );
  if (!stopped) return null;
  await purgeSession(s._id);
  await logEvent("transition", ctxOf(s), { topic: s.topicType }, { from: s.state, to: "safety_stop" });
  await logEvent("safety_stop", ctxOf(s, by), { source }, { from: s.state, to: "safety_stop" });
  return stopped;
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

  if (s.state === "paused") {
    // Content expires after 24 h (§8.3), so an old paused session can't go on; a paused
    // wrap-up still ends after its 10 minutes.
    const stale = s.startedAt && now - s.startedAt.getTime() >= CONTENT_TTL_MS;
    const wrapUpOver = s.prevState === "wrap_up" && s.wrapUpAt && now - s.wrapUpAt.getTime() >= WRAP_UP_TIMEOUT_MS;
    if (stale || wrapUpOver) return (await closeSession(s)) ?? reread();
  }

  if (s.state === "paused" && s.prevState && checkTransition(s, s.prevState, now).ok) {
    const clearReady = Object.fromEntries(s.participants.map((_, i) => [`participants.${i}.readyAt`, ""] as const));
    if (s.pause) await logEvent("resume", ctxOf(s), { to: s.prevState, after: s.pause.kind, pausedMs: now - s.pause.at.getTime(), auto: !s.participants.every((p) => p.readyAt) });
    return (await move(s, s.prevState, {}, { prevState: "", pause: "", ...clearReady })) ?? reread();
  }

  if (isActive(s.state)) {
    // Wrap-up ends when both finish, both delete, or after 10 minutes; content is purged
    // unless both chose to keep it (§8.3).
    if (s.state === "wrap_up" && checkTransition(s, "closed", now).ok) return (await closeSession(s)) ?? reread();

    // §7.2: a partner absent for 2 minutes mid-session → paused. Not in wrap-up: there is
    // nothing left to hold, and leaving after Finish is expected.
    const gone =
      s.state !== "wrap_up" && s.participants.find((p) => !p.lastSeenAt || now - p.lastSeenAt.getTime() >= AUTO_PAUSE_MS);
    if (gone) return (await pauseSession(s, gone.userId, "offline")) ?? reread();

    // Steps that wait for the AI: move once its output is stored (lib/session/ai.ts).
    // Plan-together mode: both idea lists → where they meet (screen 22).
    if (s.state === "telling" && isPlanMode(s) && s.sharedAt && checkTransition(s, "shared_review", now).ok) {
      return (await move(s, "shared_review")) ?? reread();
    }
    if (s.state === "telling" && !isPlanMode(s) && s.participants.every((p) => p.questionCount !== undefined)) {
      // Even if clarify asked nobody anything: the couple can still ask for questions.
      if (checkTransition(s, "clarifying", now).ok) return (await move(s, "clarifying")) ?? reread();
    }
    if (s.state === "reviewing_own" && s.sharedAt && checkTransition(s, "shared_review", now).ok) {
      return (await move(s, "shared_review")) ?? reread();
    }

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

/** The couple has used all its sessions (§7.1). An open session is not affected. */
export async function sessionLimitReached(coupleId: ObjectId): Promise<boolean> {
  const couple = await (await getCollection<CoupleDoc>("couples")).findOne({ _id: coupleId });
  const used = await (await sessions()).countDocuments(countedSessions(coupleId, couple?.sessionsCountFrom));
  return used >= (couple?.sessionLimit ?? MAX_SESSIONS);
}

export type StartResult = { status: "ok" | "exists"; session: SessionDoc } | { status: "limit" };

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
  if (await sessionLimitReached(user.coupleId)) {
    await logEvent("session_limit", { coupleId: user.coupleId, role: user.role });
    return { status: "limit" };
  }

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
    await logEvent("session_started", ctxOf(doc, user._id), { topic: topicType, note: !!note });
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
  const joined = await (await sessions()).updateOne(
    { _id: s._id, state: "waiting", participants: { $elemMatch: { userId, joinedAt: { $exists: false } } } },
    { $set: { "participants.$.joinedAt": now, "participants.$.lastSeenAt": now }, $inc: { version: 1 } },
  );
  // Waiting-room time-to-join (§11).
  if (joined.modifiedCount) await logEvent("joined", ctxOf(s, userId), { msToJoin: now.getTime() - s.createdAt.getTime() });
  await (await sessions()).updateOne(
    { _id: s._id, "participants.userId": userId },
    { $set: { "participants.$.lastSeenAt": now } },
  );
  return refresh((await getSession(s._id)) ?? s);
}

/** waiting → cancelled. Removes the note (no content kept, §8.3). */
async function cancelIfWaiting(id: ObjectId, reason: CancelReason, by?: ObjectId): Promise<SessionDoc | null> {
  if (!canTransition("waiting", "cancelled")) return null;
  const done = await (await sessions()).findOneAndUpdate(
    { _id: id, state: "waiting" },
    {
      $set: { state: "cancelled", cancelReason: reason, closedAt: new Date() },
      $unset: { open: "", noteToPartner: "" },
      $inc: { version: 1 },
    },
    { returnDocument: "after" },
  );
  if (done) {
    await logEvent("transition", ctxOf(done), { topic: done.topicType }, { from: "waiting", to: "cancelled" });
    await logEvent("session_cancelled", ctxOf(done, by), { reason, msWaited: Date.now() - done.createdAt.getTime() });
  }
  return done;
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
  const done = await cancelIfWaiting(s._id, reason, userId);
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
  await logEvent("check_in", ctxOf(s, userId), { cooldown }); // never the rating (private to its author)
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

/** Something shared exists that "Save summary and plan" could keep (the shared view, or
 *  in plan-together mode where the ideas meet). Before that there is nothing to keep. */
export const canKeepOnLeave = (s: SessionDoc) => !!s.sharedAt;

/** Leave (T3): ends the session for both, from any active or paused state.
 *  - keep = false (the default), or nothing shared yet: closed now; all content is purged.
 *  - keep = true: → wrap_up with the leaver finished and choosing "save". The partner sees
 *    who left and decides too; it's kept only if both choose to keep it (§8.3), and wrap-up
 *    still closes by itself after 10 minutes. */
export async function leave(s: SessionDoc, userId: ObjectId, keep = false): Promise<ActionResult> {
  const i = idx(s, userId);
  if (i < 0 || !(isActive(s.state) || s.state === "paused")) return { status: "not_allowed", reason: "not_active" };
  if (s.state === "wrap_up" && s.participants[i].doneAt) return { status: "not_allowed", reason: "already_finished" };
  const now = new Date();
  const left = { by: userId, at: now, keep: keep && canKeepOnLeave(s) };
  if (s.state !== "wrap_up" && !checkTransition({ ...s, left }, left.keep ? "wrap_up" : "closed").ok) {
    return { status: "not_allowed", reason: "not_active" };
  }
  const during = s.state === "paused" ? s.prevState : s.state;
  const clearPause: Record<string, ""> = { pause: "", prevState: "", ...Object.fromEntries(s.participants.map((_, k) => [`participants.${k}.readyAt`, ""] as const)) };
  let out: SessionDoc | null;
  if (left.keep) {
    const mine = { [`participants.${i}.saveChoice`]: "save", [`participants.${i}.doneAt`]: now, left };
    out = s.state === "wrap_up"
      ? await (await sessions()).findOneAndUpdate(
          { _id: s._id, state: "wrap_up" },
          { $set: mine, $unset: { [`participants.${i}.deleteBoth`]: "" }, $inc: { version: 1 } },
          { returnDocument: "after" },
        )
      : await move(s, "wrap_up", mine, s.state === "paused" ? clearPause : {});
  } else {
    // My "Don't save" means nothing is kept (it needs both), whatever was chosen before.
    const mine = s.participants.map((p, k) => (k === i ? { ...p, saveChoice: "none" as const } : p));
    out = await closeSession({ ...s, participants: mine }, { left, [`participants.${i}.saveChoice`]: "none" });
  }
  if (!out) return { status: "not_allowed", reason: "changed" };
  await logEvent("leave", ctxOf(s, userId), { during, keep: left.keep });
  return { status: "ok", session: await refresh(out) }; // a partner who already finished → closes now
}

/** "I'm ready" while paused. Resumes when both are ready and present (or when the timer ends, see refresh()). */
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
  await logEvent("ready", ctxOf(s, userId), { kind: s.pause?.kind ?? null });
  return { status: "ok", session: await refresh(updated) };
}

// ---------- Core loop (M6): telling → clarifying → reviewing_own → shared_review ----------

type Gate = { state: SessionState; i: number } | { error: string };

/** The participant index, if the session is in `state`. */
function gate(s: SessionDoc, userId: ObjectId, state: SessionState): Gate {
  const i = idx(s, userId);
  if (s.state !== state || i < 0) return { error: `not_${state}` };
  return { state, i };
}

/** Conditional update of one participant; bumps version; then refresh(). */
async function update(
  s: SessionDoc,
  filter: Record<string, unknown>,
  change: { $set?: Record<string, unknown>; $unset?: Record<string, ""> },
): Promise<ActionResult> {
  const updated = await (await sessions()).findOneAndUpdate(
    { _id: s._id, state: s.state, ...filter },
    { ...change, $inc: { version: 1 } },
    { returnDocument: "after" },
  );
  if (!updated) return { status: "not_allowed", reason: "changed" };
  return { status: "ok", session: await refresh(updated) };
}

/** telling: share my side (or, in plan-together mode, my ideas) with the AI. Saved before
 *  any AI call (§9.3.1). Once only. `inputMode` = typed, or voice if any of it was spoken. */
export async function submitSide(
  s: SessionDoc,
  userId: ObjectId,
  text: string,
  inputMode: "typed" | "voice" = "typed",
): Promise<ActionResult> {
  const g = gate(s, userId, "telling");
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  if (s.participants[g.i].submittedAt) return { status: "not_allowed", reason: "already_submitted" };
  await addEntry(s._id, userId, { kind: isPlanMode(s) ? "ideas" : "side", text, inputMode });
  await logEvent("side_submitted", ctxOf(s, userId), { inputMode, kind: isPlanMode(s) ? "ideas" : "side" });
  const now = new Date();
  // checkDueAt: the safety check (entry_check) runs before the AI does anything else with it.
  return update(
    s,
    { [`participants.${g.i}.submittedAt`]: { $exists: false } },
    { $set: { [`participants.${g.i}.submittedAt`]: now, [`participants.${g.i}.checkDueAt`]: now } },
  );
}

/** clarifying: answer (or skip, text = null) question `index`, in order. */
export async function answerQuestion(s: SessionDoc, userId: ObjectId, index: number, text: string | null): Promise<ActionResult> {
  const g = gate(s, userId, "clarifying");
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  const p = s.participants[g.i];
  const done = p.answeredCount ?? 0;
  if (p.clarifiedAt || index !== done || index >= (p.questionCount ?? 0)) return { status: "not_allowed", reason: "wrong_question" };
  await addEntry(s._id, userId, { kind: "clarify_answer", index, text });
  const last = done + 1 >= (p.questionCount ?? 0);
  return logged(await update(
    s,
    { [`participants.${g.i}.answeredCount`]: p.answeredCount ?? { $exists: false } },
    // A round's answers are safety-checked together, once the last one is in (one call, §9.2).
    {
      $set: {
        [`participants.${g.i}.answeredCount`]: done + 1,
        ...(last && { [`participants.${g.i}.clarifiedAt`]: new Date(), [`participants.${g.i}.checkDueAt`]: new Date() }),
      },
    },
  ), s, userId, "clarify_answer", { index, skipped: text === null });
}

/** clarifying: the offer of more questions, after each round but the last, once my own are
 *  done. More questions need both (T2); one "no" moves both on to the summaries. A "yes" can
 *  be taken back until the partner says yes to the same offer. */
export async function moreQuestions(s: SessionDoc, userId: ObjectId, yes: boolean): Promise<ActionResult> {
  const g = gate(s, userId, "clarifying");
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  const p = s.participants[g.i];
  const other = s.participants.findIndex((_, i) => i !== g.i);
  if (!questionsDone(s, p)) return { status: "not_allowed", reason: "questions_first" };
  const offer = (p.moreRounds ?? 0) + 1; // 1 or 2
  if (offer > MORE_ROUNDS_MAX) return { status: "not_allowed", reason: "no_more_questions" };
  const saidYes = (p.moreYes ?? 0) >= offer;
  if (s.participants.some((x) => x.noMore) || (yes && saidYes)) return { status: "not_allowed", reason: "already_decided" };
  return logged(await update(
    s,
    {
      [`participants.${g.i}.moreYes`]: p.moreYes ?? { $exists: false },
      [`participants.${g.i}.noMore`]: { $exists: false },
      ...(saidYes && { [`participants.${other}.moreYes`]: { $not: { $gte: offer } } }), // both said yes: it's decided
    },
    { $set: { [`participants.${g.i}.moreYes`]: yes ? offer : offer - 1, ...(!yes && { [`participants.${g.i}.noMore`]: true }) } },
  ), s, userId, "more_questions", { yes, offer });
}

/** reviewing_own: my summary is ready, not being rewritten, not yet confirmed. */
function reviewGate(s: SessionDoc, userId: ObjectId): Gate {
  const g = gate(s, userId, "reviewing_own");
  if ("error" in g) return g;
  const p = s.participants[g.i];
  if (!p.summaryAt || p.rewriting) return { error: "summary_not_ready" };
  if (p.ownConfirmedAt) return { error: "already_confirmed" };
  return g;
}
const editable = (i: number) => ({
  [`participants.${i}.summaryAt`]: { $exists: true },
  [`participants.${i}.rewriting`]: { $ne: true },
  [`participants.${i}.ownConfirmedAt`]: { $exists: false },
});

/** "Yes, this is me". */
export async function acceptSummary(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  const g = reviewGate(s, userId);
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  await setSummaryConfirmed(s._id, userId, true);
  return logged(await update(s, editable(g.i), { $set: { [`participants.${g.i}.ownConfirmedAt`]: new Date() } }), s, userId, "summary_accept");
}

/** "Edit myself": replaces the summary text; it stays private until confirmed. */
export async function editSummary(s: SessionDoc, userId: ObjectId, text: string): Promise<ActionResult> {
  const g = reviewGate(s, userId);
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  const stop = await stopIfFlagged(s, userId, text);
  if (stop) return stop;
  await editSummaryText(s._id, userId, text);
  return logged(await update(s, editable(g.i), {}), s, userId, "summary_edit");
}

/** "Explain to the AI": saves the correction, then the AI rewrites (rewrite_own). */
export async function explainSummary(s: SessionDoc, userId: ObjectId, text: string, reasons: string[]): Promise<ActionResult> {
  const g = reviewGate(s, userId);
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  await addEntry(s._id, userId, { kind: "explain", text, reasons });
  return logged(
    await update(s, editable(g.i), {
      $set: { [`participants.${g.i}.rewriting`]: true, [`participants.${g.i}.checkDueAt`]: new Date() },
    }),
    s, userId, "summary_explain", { reasons },
  );
}

/** "Change my summary" while waiting for the partner to confirm. */
export async function reopenSummary(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  const g = gate(s, userId, "reviewing_own");
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  if (!s.participants[g.i].ownConfirmedAt || s.sharedAt) return { status: "not_allowed", reason: "not_confirmed" };
  await setSummaryConfirmed(s._id, userId, false);
  return logged(
    await update(s, { [`participants.${g.i}.ownConfirmedAt`]: { $exists: true }, sharedAt: { $exists: false } }, {
      $unset: { [`participants.${g.i}.ownConfirmedAt`]: "" },
    }),
    s, userId, "summary_reopen",
  );
}

/** shared_review: "This is fair". */
export async function markFair(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  const g = gate(s, userId, "shared_review");
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  if (s.participants[g.i].fairAt) return { status: "not_allowed", reason: "already_fair" };
  return logged(
    await update(s, { [`participants.${g.i}.fairAt`]: { $exists: false } }, { $set: { [`participants.${g.i}.fairAt`]: new Date() } }),
    s, userId, "fair",
  );
}

/** shared_review: "Something's missing" sends only this partner back to their own
 *  summary (DR2). The shared view is removed; it is rebuilt after both confirm again. */
export async function somethingMissing(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  const g = gate(s, userId, "shared_review");
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  if (s.participants.every((p) => p.fairAt)) return { status: "not_allowed", reason: "both_found_it_fair" };
  const reopened = { ...s, participants: s.participants.map((p, i) => (i === g.i ? { ...p, ownConfirmedAt: undefined } : p)) };
  if (!checkTransition(reopened, "reviewing_own").ok) return { status: "not_allowed", reason: "illegal" };

  const fair = Object.fromEntries(
    s.participants.flatMap((_, i) => [[`participants.${i}.fairAt`, ""], [`participants.${i}.wantsOptions`, ""]] as const),
  );
  const moved = await move(s, "reviewing_own", {}, { [`participants.${g.i}.ownConfirmedAt`]: "", sharedAt: "", ...fair });
  if (!moved) return { status: "not_allowed", reason: "changed" };
  await setSummaryConfirmed(s._id, userId, false);
  await deleteSharedView(s._id);
  await logEvent("something_missing", ctxOf(s, userId));
  return { status: "ok", session: moved };
}

// ---------- Options, suggestion and plan (M7) ----------

/** "Show options": needs both partners (T2); moves on by itself when both found it fair and both
 *  asked. For every topic, from the shared view or while planning. */
export async function wantOptions(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  const g = gate(s, userId, s.state === "planning" ? "planning" : "shared_review");
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  const p = s.participants[g.i];
  const fair = isPlanMode(s) || !!p.fairAt; // plan-together mode has no fair step
  if (!fair || p.wantsOptions || s.optionsAt) return { status: "not_allowed", reason: "fair_first" };
  const taps = 1 + s.participants.filter((x, i) => i !== g.i && x.wantsOptions).length;
  return logged(
    await update(s, isPlanMode(s) ? {} : { [`participants.${g.i}.fairAt`]: { $exists: true } }, { $set: { [`participants.${g.i}.wantsOptions`]: true } }),
    s, userId, "want_options", { taps },
  );
}

/** "Suggest one": needs both partners (T2), and the options must be there. */
export async function wantSuggestion(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  const g = gate(s, userId, "options_shown");
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  if (!s.optionsAt || s.participants[g.i].wantsSuggestion) return { status: "not_allowed", reason: "no_options_yet" };
  const taps = 1 + s.participants.filter((x, i) => i !== g.i && x.wantsSuggestion).length;
  return logged(
    await update(s, { optionsAt: { $exists: true } }, { $set: { [`participants.${g.i}.wantsSuggestion`]: true } }),
    s, userId, "want_suggestion", { taps },
  );
}

const CHOICE_TARGET: Record<Choice, SessionState> = { plan: "planning", done: "wrap_up", skip_plan: "wrap_up", suggested: "planning" };

/** "Write our own plan" / "We'll take it from here" / "Skip the plan": either partner (T3).
 *  The other sees who chose it. */
export async function choose(s: SessionDoc, userId: ObjectId, kind: Choice): Promise<ActionResult> {
  if (idx(s, userId) < 0) return { status: "not_allowed", reason: "not_participant" };
  if ((kind === "skip_plan") !== (s.state === "planning")) return { status: "not_allowed", reason: "wrong_state" };
  const to = CHOICE_TARGET[kind];
  const next = kind === "skip_plan" ? { ...s, planSkipped: true } : s;
  const check = checkTransition(next, to);
  if (!check.ok) return { status: "not_allowed", reason: check.reason };
  if (kind === "suggested") {
    // "Use this as our plan" (screen 22): the AI's starting point, in the chooser's language.
    const me = s.participants[idx(s, userId)];
    const overlap = isPlanMode(s) ? await readIdeaOverlap(s._id, me.role) : null;
    if (!overlap) return { status: "not_allowed", reason: "no_suggested_plan" };
    await startPlan(s._id, overlap.suggestedPlan);
  } else if (to === "planning") await startPlan(s._id);
  const moved = await move(s, to, { choice: { by: userId, kind, at: new Date() }, ...(kind === "skip_plan" && { planSkipped: true }) });
  if (moved) await logEvent("choice", ctxOf(s, userId), { kind, from: s.state });
  return moved ? { status: "ok", session: moved } : { status: "not_allowed", reason: "changed" };
}

/** Any change to the plan clears both "We agree" taps: you always agree to the same text. */
const clearAgreed = (s: SessionDoc) =>
  Object.fromEntries(s.participants.map((_, i) => [`participants.${i}.planAgreedAt`, ""] as const));

/** Saves the shared plan if nobody changed it since `rev`. If the partner saved in between
 *  and the editor sent `base` (the text its edit started from), the two edits are merged
 *  when they touch different parts (lib/merge.ts); only a real clash is refused (409). */
export async function editPlan(
  s: SessionDoc,
  userId: ObjectId,
  rev: number,
  text: string,
  tidied = false,
  base?: string,
): Promise<ActionResult> {
  const g = gate(s, userId, "planning");
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  const stop = await stopIfFlagged(s, userId, text);
  if (stop) return stop;
  const role = s.participants[g.i].role;
  let saved = await writePlan(s._id, rev, text, role, tidied);
  const merged = saved === null;
  // Stale: merge with what's there now (a few tries, in case the partner saves again meanwhile).
  for (let tries = 0; saved === null && base !== undefined && tries < 3; tries++) {
    const current = await readPlan(s._id);
    if (!current) break;
    const result = merge3(base, text, current.text);
    if (result === null || result.length > PLAN_MAX) break;
    saved = await writePlan(s._id, current.rev, result, role, false);
  }
  if (saved === null) {
    if (base !== undefined) await logEvent("plan_clash", ctxOf(s, userId)); // both changed the same words
    return { status: "not_allowed", reason: "plan_changed" };
  }
  return logged(await update(s, {}, { $unset: clearAgreed(s) }), s, userId, "plan_edit", { tidied, merged });
}

/** "We agree" with the plan at revision `rev`, the one this partner is looking at. */
export async function agreePlan(s: SessionDoc, userId: ObjectId, rev: number): Promise<ActionResult> {
  const g = gate(s, userId, "planning");
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  const plan = await readPlan(s._id);
  if (!plan || plan.rev !== rev) return { status: "not_allowed", reason: "plan_changed" };
  if (!plan.text.trim()) return { status: "not_allowed", reason: "empty_plan" };
  if (s.participants[g.i].planAgreedAt) return { status: "not_allowed", reason: "already_agreed" };
  const key = `participants.${g.i}.planAgreedAt`;
  const r = await update(s, { [key]: { $exists: false } }, { $set: { [key]: new Date() } });
  // The partner may have edited in between: an agreement only counts for the text it was given to.
  if (r.status === "ok" && (await readPlan(s._id))?.rev !== rev) {
    await (await sessions()).updateOne({ _id: s._id, state: "planning" }, { $unset: { [key]: "" }, $inc: { version: 1 } });
    return { status: "not_allowed", reason: "plan_changed" };
  }
  return logged(r, s, userId, "plan_agree");
}

// ---------- Calm and safety (M8) ----------

/** The local keyword screen for text that gets no AI check of its own (an own edit, the
 *  plan): a safety cue stops the session (§8.7). null = carry on. */
async function stopIfFlagged(s: SessionDoc, userId: ObjectId, text: string): Promise<ActionResult | null> {
  if (screenText(text) === "none") return null;
  const stopped = await safetyStop(s, userId, "keywords");
  return stopped ? { status: "ok", session: stopped } : { status: "not_allowed", reason: "changed" };
}

/** Heat suggestion (DR5), shown to the writer only: "Take a 2-minute pause". The partner
 *  sees the same cool-down as from the check-in, never why. */
export async function heatPause(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  const i = idx(s, userId);
  if (i < 0 || !isActive(s.state) || !s.participants[i].heatAt) return { status: "not_allowed", reason: "no_suggestion" };
  const cleared = await (await sessions()).findOneAndUpdate(
    { _id: s._id, state: s.state, [`participants.${i}.heatAt`]: { $exists: true } },
    { $unset: { [`participants.${i}.heatAt`]: "" }, $inc: { version: 1 } },
    { returnDocument: "after" },
  );
  if (!cleared) return { status: "not_allowed", reason: "changed" };
  await logEvent("heat_accepted", ctxOf(s, userId));
  return { status: "ok", session: (await pauseSession(cleared, userId, "cooldown")) ?? cleared };
}

/** "I'm okay, keep going". */
export async function heatDismiss(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  const i = idx(s, userId);
  if (i < 0 || !s.participants[i].heatAt) return { status: "not_allowed", reason: "no_suggestion" };
  const r = await update(s, { [`participants.${i}.heatAt`]: { $exists: true } }, { $unset: { [`participants.${i}.heatAt`]: "" } });
  if (r.status === "ok") await logEvent("heat_dismissed", ctxOf(s, userId));
  return r;
}

// ---------- Wrap-up and saved sessions (M9, §7.3, §8.3, §8.4, T5) ----------

function wrapGate(s: SessionDoc, userId: ObjectId): Gate {
  const g = gate(s, userId, "wrap_up");
  if ("error" in g) return g;
  if (s.participants[g.i].doneAt) return { error: "already_finished" };
  return g;
}
const notFinished = (i: number) => ({ [`participants.${i}.doneAt`]: { $exists: false } });

/** "What should we keep?" Each partner's own choice; only kept if both choose it. */
export async function setSaveChoice(s: SessionDoc, userId: ObjectId, choice: SaveChoice): Promise<ActionResult> {
  const g = wrapGate(s, userId);
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  if (s.participants[g.i].deletedAt && choice !== "none") return { status: "not_allowed", reason: "deleted_for_me" };
  // "Remember for next time" needs "Remember past sessions" on for both (screen 21, T5).
  if (choice === "remember" && !(await bothRememberPast(s.coupleId))) return { status: "not_allowed", reason: "memory_off" };
  const r = await update(s, notFinished(g.i), {
    $set: { [`participants.${g.i}.saveChoice`]: choice },
    // Choosing to keep it takes back an earlier "Delete for both".
    ...(choice !== "none" && { $unset: { [`participants.${g.i}.deleteBoth`]: "" } }),
  });
  if (r.status === "ok") await logEvent("save_choice", ctxOf(s, userId), { choice });
  return r;
}

/** "Finish". The session closes when both finish (or after 10 minutes). */
export async function finish(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  const g = wrapGate(s, userId);
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  return logged(await update(s, notFinished(g.i), { $set: { [`participants.${g.i}.doneAt`]: new Date() } }), s, userId, "finish", {
    saveChoice: s.participants[g.i].saveChoice ?? "none",
  });
}

/** Both deleted a saved session for themselves, or both asked to delete it: it's gone. */
async function eraseSaved(s: SessionDoc): Promise<SessionDoc> {
  await deleteSharedContent(s._id);
  return (
    (await (await sessions()).findOneAndUpdate(
      { _id: s._id, state: "closed" },
      { $unset: { saved: "" }, $set: { deletedAt: new Date() }, $inc: { version: 1 } },
      { returnDocument: "after" },
    )) ?? s
  );
}

/** One partner's tap on a saved (closed) session. Returns null if not allowed. */
async function markSaved(s: SessionDoc, i: number, set: Record<string, unknown>, unless: string) {
  return (await sessions()).findOneAndUpdate(
    { _id: s._id, state: "closed", saved: { $exists: true }, [`participants.${i}.${unless}`]: { $exists: false } },
    { $set: set, $inc: { version: 1 } },
    { returnDocument: "after" },
  );
}

/** "Delete for me" (§8.4): in wrap-up, removes my own private content now and means I
 *  don't save it. On a saved session, removes it from my list; once both have, it's deleted. */
export async function deleteForMe(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  const i = idx(s, userId);
  if (i < 0) return { status: "not_allowed", reason: "not_participant" };
  let r: ActionResult;
  if (s.state === "wrap_up") {
    const g = wrapGate(s, userId);
    if ("error" in g) return { status: "not_allowed", reason: g.error };
    if (s.participants[i].deletedAt) return { status: "not_allowed", reason: "already_deleted" };
    await deleteMine(s._id, userId);
    r = await update(s, notFinished(i), {
      $set: { [`participants.${i}.deletedAt`]: new Date(), [`participants.${i}.saveChoice`]: "none" },
    });
  } else if (s.state === "closed" && s.saved) {
    const updated = await markSaved(s, i, { [`participants.${i}.deletedAt`]: new Date() }, "deletedAt");
    if (!updated) return { status: "not_allowed", reason: "already_deleted" };
    r = { status: "ok", session: updated.participants.every((p) => p.deletedAt) ? await eraseSaved(updated) : updated };
  } else {
    return { status: "not_allowed", reason: "nothing_to_delete" };
  }
  if (r.status === "ok") await logEvent("delete_me", ctxOf(s, userId), { when: s.state });
  return r;
}

/** "Delete for both" (T3: only deletion needs both). One tap waits for the other. */
export async function deleteForBoth(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  const i = idx(s, userId);
  if (i < 0) return { status: "not_allowed", reason: "not_participant" };
  let r: ActionResult;
  if (s.state === "wrap_up") {
    const g = wrapGate(s, userId);
    if ("error" in g) return { status: "not_allowed", reason: g.error };
    if (s.participants[i].deleteBoth) return { status: "not_allowed", reason: "already_asked" };
    // Both asked → refresh() closes the session with nothing kept.
    r = await update(s, notFinished(i), {
      $set: { [`participants.${i}.deleteBoth`]: true, [`participants.${i}.saveChoice`]: "none" },
    });
  } else if (s.state === "closed" && s.saved) {
    const updated = await markSaved(s, i, { [`participants.${i}.deleteBoth`]: true }, "deleteBoth");
    if (!updated) return { status: "not_allowed", reason: "already_asked" };
    r = { status: "ok", session: updated.participants.every((p) => p.deleteBoth) ? await eraseSaved(updated) : updated };
  } else {
    return { status: "not_allowed", reason: "nothing_to_delete" };
  }
  if (r.status === "ok") await logEvent("delete_both", ctxOf(s, userId), { when: s.state });
  return r;
}

/** "Forget this" (T5): either partner turns memory off for a remembered session.
 *  The save itself stays; the other partner is told. */
export async function forget(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  const i = idx(s, userId);
  if (i < 0 || s.state !== "closed" || !s.saved?.remember || s.participants[i].deletedAt) {
    return { status: "not_allowed", reason: "not_remembered" };
  }
  const updated = await (await sessions()).findOneAndUpdate(
    { _id: s._id, state: "closed", "saved.remember": true },
    { $set: { "saved.remember": false, "saved.forgotBy": userId }, $inc: { version: 1 } },
    { returnDocument: "after" },
  );
  if (!updated) return { status: "not_allowed", reason: "changed" };
  await logEvent("forget", ctxOf(s, userId));
  return { status: "ok", session: updated };
}

/** The couple's saved sessions that this user hasn't deleted for themselves (Home). */
export async function savedSessions(coupleId: ObjectId, userId: ObjectId): Promise<SessionDoc[]> {
  return (await sessions())
    .find({
      coupleId,
      state: "closed",
      saved: { $exists: true },
      participants: { $elemMatch: { userId, deletedAt: { $exists: false } } },
    })
    .sort({ closedAt: -1 })
    .limit(20)
    .toArray();
}

/** T5 / G12: the couple's most recent session that BOTH chose to remember, and that
 *  nobody has forgotten or deleted. The AI may use it as background in a later session. */
export async function rememberedSession(coupleId: ObjectId, excludeId?: ObjectId): Promise<SessionDoc | null> {
  // "Remember past sessions" (screen 21) must be on for both; turning it off keeps saves unused.
  if (!(await bothRememberPast(coupleId))) return null;
  return (await sessions()).findOne(
    {
      coupleId,
      ...(excludeId && { _id: { $ne: excludeId } }),
      state: "closed",
      "saved.remember": true,
      "participants.deletedAt": { $exists: false },
      "participants.deleteBoth": { $exists: false },
    },
    { sort: { closedAt: -1 } },
  );
}

// ---------- Micro-survey (screen 17, spec §11) ----------

export const SURVEY_ITEMS = ["accurate", "fair", "understood", "easy", "reliable"] as const;
export const SURVEY_COMMENT_MAX = 500;

/** One partner's answers. No relationship content: five 1–5 ratings and an optional
 *  comment about the app. Kept for research (not purged, §8.3); never shown to the partner. */
export interface SurveyDoc {
  sessionId: ObjectId;
  coupleCode: string;
  role: Role;
  skipped: boolean;
  answers?: Record<(typeof SURVEY_ITEMS)[number], number>;
  comment?: string;
  at: Date;
}

/** After Finish, each partner answers (or skips) once, in wrap-up or after the close. */
export async function answerSurvey(
  s: SessionDoc,
  userId: ObjectId,
  answers: number[] | null, // null = Skip
  comment?: string,
): Promise<ActionResult> {
  const i = idx(s, userId);
  if (i < 0 || (s.state !== "wrap_up" && s.state !== "closed")) return { status: "not_allowed", reason: "no_survey" };
  const p = s.participants[i];
  if (!p.doneAt || p.surveyAt) return { status: "not_allowed", reason: p.surveyAt ? "already_answered" : "finish_first" };
  const marked = await (await sessions()).findOneAndUpdate(
    { _id: s._id, [`participants.${i}.doneAt`]: { $exists: true }, [`participants.${i}.surveyAt`]: { $exists: false } },
    { $set: { [`participants.${i}.surveyAt`]: new Date() }, $inc: { version: 1 } },
    { returnDocument: "after" },
  );
  if (!marked) return { status: "not_allowed", reason: "already_answered" };
  const doc: SurveyDoc = {
    sessionId: s._id,
    coupleCode: await getCoupleCode(s.coupleId),
    role: p.role,
    skipped: !answers,
    ...(answers && { answers: Object.fromEntries(SURVEY_ITEMS.map((k, n) => [k, answers[n]])) as SurveyDoc["answers"] }),
    ...(answers && comment && { comment }),
    at: new Date(),
  };
  await (await getCollection<SurveyDoc>("surveys")).insertOne(doc);
  await logEvent(answers ? "survey_submitted" : "survey_skipped", ctxOf(s, userId));
  return { status: "ok", session: await refresh(marked) };
}
