// Session persistence (spec §7, §7.4). Server-only.
// Every change is a conditional update on the current state and bumps
// `version` (clients poll /state). Rules that depend on time or on both
// partners (30-min timeout, auto-start, auto-advance, offline auto-pause,
// resume) are applied by refresh() on every read and after every action.
import { MongoServerError, ObjectId } from "mongodb";
import { getCollection } from "@/lib/db";
import type { Role, UserDoc } from "@/lib/auth";
import { addEntry, deleteSharedView, editSummaryText, readPlan, setSummaryConfirmed, startPlan, writePlan } from "./content";
import {
  AUTO_ADVANCE,
  AUTO_PAUSE_MS,
  HIGH_TENSION,
  canTransition,
  WAIT_TIMEOUT_MS,
  checkTransition,
  isActive,
  type CancelReason,
  type Choice,
  type MachineParticipant,
  type PauseKind,
  type SessionState,
  type TopicType,
} from "./machine";

export interface Participant extends MachineParticipant {
  userId: ObjectId;
  role: Role;
  lastSeenAt?: Date; // in-session heartbeat
  // AI progress for this partner (no content; the content is in privateEntries / privateSummaries)
  questionCount?: number; // clarify result; 0 = no questions needed
  answeredCount?: number; // questions answered or skipped
  summaryAt?: Date; // own summary ready to review
  rewriting?: boolean; // an "Explain to the AI" rewrite is pending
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
  sharedAt?: Date; // the shared view exists (both confirmed, shared_view done)
  optionsAt?: Date; // the options exist (M7)
  suggestionAt?: Date; // the suggestion exists (M7)
  choice?: { by: ObjectId; kind: Choice; at: Date }; // who moved you both on, and how (shown to both)
  ai?: { lockUntil?: Date; brk?: AiBreak }; // the AI worker's lock and break (lib/session/ai.ts)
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
  if (to === "wrap_up" && !s.wrapUpAt) set = { wrapUpAt: new Date(), ...set }; // starts the 10-minute wrap-up clock
  return (await sessions()).findOneAndUpdate(
    { _id: s._id, state: s.state },
    { $set: { state: to, ...set }, $inc: { version: 1 }, ...(Object.keys(unset).length && { $unset: unset }) },
    { returnDocument: "after" },
  );
}

/** active → paused. Remembers where to come back to and clears "I'm ready". */
export async function pauseSession(s: SessionDoc, by: ObjectId, kind: PauseKind) {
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

    // Steps that wait for the AI: move once its output is stored (lib/session/ai.ts).
    if (s.state === "telling" && s.participants.every((p) => p.questionCount !== undefined)) {
      // clarify asked nobody anything → straight to the summaries (§9.2)
      const to = s.participants.every((p) => p.questionCount === 0) ? "reviewing_own" : "clarifying";
      if (checkTransition(s, to, now).ok) return (await move(s, to)) ?? reread();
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

/** telling: share my side with the AI. Saved before any AI call (§9.3.1). Once only. */
export async function submitSide(s: SessionDoc, userId: ObjectId, text: string): Promise<ActionResult> {
  const g = gate(s, userId, "telling");
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  if (s.participants[g.i].submittedAt) return { status: "not_allowed", reason: "already_submitted" };
  await addEntry(s._id, userId, { kind: "side", text, inputMode: "typed" });
  return update(s, { [`participants.${g.i}.submittedAt`]: { $exists: false } }, { $set: { [`participants.${g.i}.submittedAt`]: new Date() } });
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
  return update(
    s,
    { [`participants.${g.i}.answeredCount`]: p.answeredCount ?? { $exists: false } },
    { $set: { [`participants.${g.i}.answeredCount`]: done + 1, ...(last && { [`participants.${g.i}.clarifiedAt`]: new Date() }) } },
  );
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
  return update(s, editable(g.i), { $set: { [`participants.${g.i}.ownConfirmedAt`]: new Date() } });
}

/** "Edit myself": replaces the summary text; it stays private until confirmed. */
export async function editSummary(s: SessionDoc, userId: ObjectId, text: string): Promise<ActionResult> {
  const g = reviewGate(s, userId);
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  await editSummaryText(s._id, userId, text);
  return update(s, editable(g.i), {});
}

/** "Explain to the AI": saves the correction, then the AI rewrites (rewrite_own). */
export async function explainSummary(s: SessionDoc, userId: ObjectId, text: string, reasons: string[]): Promise<ActionResult> {
  const g = reviewGate(s, userId);
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  await addEntry(s._id, userId, { kind: "explain", text, reasons });
  return update(s, editable(g.i), { $set: { [`participants.${g.i}.rewriting`]: true } });
}

/** "Change my summary" while waiting for the partner to confirm. */
export async function reopenSummary(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  const g = gate(s, userId, "reviewing_own");
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  if (!s.participants[g.i].ownConfirmedAt || s.sharedAt) return { status: "not_allowed", reason: "not_confirmed" };
  await setSummaryConfirmed(s._id, userId, false);
  return update(s, { [`participants.${g.i}.ownConfirmedAt`]: { $exists: true }, sharedAt: { $exists: false } }, {
    $unset: { [`participants.${g.i}.ownConfirmedAt`]: "" },
  });
}

/** shared_review: "This is fair". */
export async function markFair(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  const g = gate(s, userId, "shared_review");
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  if (s.participants[g.i].fairAt) return { status: "not_allowed", reason: "already_fair" };
  return update(s, { [`participants.${g.i}.fairAt`]: { $exists: false } }, { $set: { [`participants.${g.i}.fairAt`]: new Date() } });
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
  return { status: "ok", session: moved };
}

// ---------- Options, suggestion and plan (M7) ----------

/** "Show options": needs both partners (T2); moves on by itself when both found it fair and both asked. */
export async function wantOptions(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  const g = gate(s, userId, "shared_review");
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  const p = s.participants[g.i];
  if (!p.fairAt || p.wantsOptions) return { status: "not_allowed", reason: "fair_first" };
  return update(s, { [`participants.${g.i}.fairAt`]: { $exists: true } }, { $set: { [`participants.${g.i}.wantsOptions`]: true } });
}

/** "Suggest one": needs both partners (T2), and the options must be there. */
export async function wantSuggestion(s: SessionDoc, userId: ObjectId): Promise<ActionResult> {
  const g = gate(s, userId, "options_shown");
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  if (!s.optionsAt || s.participants[g.i].wantsSuggestion) return { status: "not_allowed", reason: "no_options_yet" };
  return update(s, { optionsAt: { $exists: true } }, { $set: { [`participants.${g.i}.wantsSuggestion`]: true } });
}

const CHOICE_TARGET: Record<Choice, SessionState> = { plan: "planning", done: "wrap_up", skip_plan: "wrap_up" };

/** "Write our own plan" / "We'll take it from here" / "Skip the plan": either partner (T3).
 *  The other sees who chose it. */
export async function choose(s: SessionDoc, userId: ObjectId, kind: Choice): Promise<ActionResult> {
  if (idx(s, userId) < 0) return { status: "not_allowed", reason: "not_participant" };
  if ((kind === "skip_plan") !== (s.state === "planning")) return { status: "not_allowed", reason: "wrong_state" };
  const to = CHOICE_TARGET[kind];
  const next = kind === "skip_plan" ? { ...s, planSkipped: true } : s;
  const check = checkTransition(next, to);
  if (!check.ok) return { status: "not_allowed", reason: check.reason };
  if (to === "planning") await startPlan(s._id);
  const moved = await move(s, to, { choice: { by: userId, kind, at: new Date() }, ...(kind === "skip_plan" && { planSkipped: true }) });
  return moved ? { status: "ok", session: moved } : { status: "not_allowed", reason: "changed" };
}

/** Any change to the plan clears both "We agree" taps: you always agree to the same text. */
const clearAgreed = (s: SessionDoc) =>
  Object.fromEntries(s.participants.map((_, i) => [`participants.${i}.planAgreedAt`, ""] as const));

/** Saves the shared plan if nobody changed it since `rev` (else "changed": reload and merge). */
export async function editPlan(s: SessionDoc, userId: ObjectId, rev: number, text: string, tidied = false): Promise<ActionResult> {
  const g = gate(s, userId, "planning");
  if ("error" in g) return { status: "not_allowed", reason: g.error };
  const saved = await writePlan(s._id, rev, text, s.participants[g.i].role, tidied);
  if (saved === null) return { status: "not_allowed", reason: "plan_changed" };
  return update(s, {}, { $unset: clearAgreed(s) });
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
  return r;
}
