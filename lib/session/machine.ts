// Session state machine (spec §7.3). Pure: no database, no "@/" imports, so
// tests/machine.test.ts can load it with plain Node.
//
//   waiting → check_in → telling → clarifying → reviewing_own → shared_review
//           → [options_shown → recommendation_shown] → planning → wrap_up → closed
//   waiting → cancelled            (Not now / Cancel / 30-min timeout)
//   any active → paused → back to the previous state (both present, and both "I'm ready" or the 2 minutes are over)
//   any active → safety_stop       (§8.7)
//   any active or paused → closed, or → wrap_up (Leave: ends the session for both; → wrap_up
//                                    when the leaver wants to keep it and the partner decides too)

export const STATES = [
  "waiting", "check_in", "telling", "clarifying", "reviewing_own", "shared_review",
  "options_shown", "recommendation_shown", "planning", "wrap_up", "closed",
  "cancelled", "paused", "safety_stop",
] as const;
export type SessionState = (typeof STATES)[number];

/** The working states of a live session (Pause and Leave are allowed in all of them). */
export const ACTIVE_STATES = [
  "check_in", "telling", "clarifying", "reviewing_own", "shared_review",
  "options_shown", "recommendation_shown", "planning", "wrap_up",
] as const satisfies readonly SessionState[];
export type ActiveState = (typeof ACTIVE_STATES)[number];

export function isActive(state: string): state is ActiveState {
  return (ACTIVE_STATES as readonly string[]).includes(state);
}

/** "Open" = not ended. Only one open session per couple (§7.1). A safety stop ends
 *  the session (T6: joint features stop), so the couple can start again another time. */
export function isOpen(state: SessionState): boolean {
  return state !== "closed" && state !== "cancelled" && state !== "safety_stop";
}

const PAUSE_OR_STOP = ["paused", "safety_stop"] as const;
// Leave (T3) ends the session: → closed, or → wrap_up so the partner can choose to keep it too.
const LEAVE = ["wrap_up", "closed"] as const;

export const TRANSITIONS: Record<SessionState, readonly SessionState[]> = {
  waiting: ["check_in", "cancelled"],
  check_in: ["telling", ...PAUSE_OR_STOP, ...LEAVE],
  // telling → shared_review in plan-together mode (both idea lists → where they meet, screen 22)
  telling: ["clarifying", "shared_review", ...PAUSE_OR_STOP, ...LEAVE],
  clarifying: ["reviewing_own", ...PAUSE_OR_STOP, ...LEAVE],
  reviewing_own: ["shared_review", ...PAUSE_OR_STOP, ...LEAVE],
  // → reviewing_own: "Something's missing" (that partner only); → wrap_up: "We'll take it from here"
  shared_review: ["reviewing_own", "options_shown", "planning", ...PAUSE_OR_STOP, ...LEAVE],
  options_shown: ["recommendation_shown", "planning", ...PAUSE_OR_STOP, ...LEAVE],
  recommendation_shown: ["planning", ...PAUSE_OR_STOP, ...LEAVE],
  planning: ["options_shown", ...PAUSE_OR_STOP, ...LEAVE], // → options: one partner may start the plan before both asked
  wrap_up: ["closed", ...PAUSE_OR_STOP],
  // Resume goes back to prevState only (guard). → closed: the end-of-session rules (M9).
  // → safety_stop: a safety check can finish while the session is paused (§8.7).
  paused: [...ACTIVE_STATES, "closed", "safety_stop"],
  safety_stop: ["closed"],
  closed: [],
  cancelled: [],
};

export function canTransition(from: SessionState, to: SessionState): boolean {
  return TRANSITIONS[from].includes(to);
}

// ---------- Timing (spec §3, §7.1, §7.2, §7.3) ----------

export const PRESENT_MS = 20_000; // "present" = heartbeat in the last 20 s
export const AWAY_NOTICE_MS = 45_000; // "Your partner seems to be offline. We'll wait."
export const AUTO_PAUSE_MS = 2 * 60_000; // absent 2 min mid-session → paused
export const WAIT_TIMEOUT_MS = 30 * 60_000; // waiting room auto-cancel
export const WRAP_UP_TIMEOUT_MS = 10 * 60_000; // wrap_up → closed
export const COOLDOWN_MS = 2 * 60_000; // the breathing pause timer; when it ends, the session resumes by itself
export const AI_RETRY_MS = 60_000; // assistant break: try again every 60 s (§9.3)
export const AI_GIVE_UP_MS = 10 * 60_000; // …for up to 10 minutes, then pause
export const CONTENT_TTL_MS = 24 * 60 * 60_000; // content purgeAfter (§8.3); a session older than this can't go on

export function isPresent(lastSeenAt: Date | undefined, now = Date.now()): boolean {
  return !!lastSeenAt && now - lastSeenAt.getTime() < PRESENT_MS;
}

// ---------- Guards ----------

/** The fields the guards read (a subset of the stored session, spec §7.4). */
export interface MachineParticipant {
  joinedAt?: Date;
  lastSeenAt?: Date;
  checkIn?: { rating: number; at: Date };
  submittedAt?: Date;
  clarifiedAt?: Date; // answered or skipped every question asked so far
  moreYes?: number; // how many offers of more questions this partner said yes to; a round needs both (T2)
  noMore?: boolean; // "Go to our summaries": one is enough, no more offers
  moreRounds?: number; // follow-up rounds written for this partner (0 to MORE_ROUNDS_MAX)
  ownConfirmedAt?: Date;
  fairAt?: Date;
  wantsOptions?: boolean;
  wantsSuggestion?: boolean;
  planAgreedAt?: Date;
  readyAt?: Date;
  doneAt?: Date; // finished wrap-up
  deleteBoth?: boolean; // tapped "Delete for both" (needs both, §8.4)
}

export interface MachineSession {
  state: SessionState;
  topicType?: TopicType; // "plan" = plan-together mode: ideas → where they meet → plan
  prevState?: SessionState;
  pause?: { at: Date };
  planSkipped?: boolean;
  optionsAt?: Date; // the options exist
  wrapUpAt?: Date;
  left?: { at: Date }; // a partner tapped Leave: the session ends (T3)
  participants: MachineParticipant[];
}

type Guard = (s: MachineSession, now: number) => string | null; // null = allowed

const both = (s: MachineSession, ok: (p: MachineParticipant) => boolean) =>
  s.participants.length === 2 && s.participants.every(ok);
export const isPlanMode = (s: { topicType?: TopicType }) => s.topicType === "plan";

/** Clarifying questions per partner, round by round (team decision 2026-12-26): 3, then 3
 *  more and 4 more, each only if both ask for it. At most 10 each. */
export const QUESTION_ROUNDS = [3, 3, 4] as const;
export const QUESTIONS_MAX = QUESTION_ROUNDS.reduce((sum, n) => sum + n, 0);
export const MORE_ROUNDS_MAX = QUESTION_ROUNDS.length - 1;

/** Both asked for a follow-up round that isn't written for this partner yet. */
export const roundDue = (s: { participants: MachineParticipant[] }, p: MachineParticipant) =>
  s.participants.length === 2 && s.participants.every((x) => (x.moreYes ?? 0) > (p.moreRounds ?? 0));

/** Answered or skipped everything, with no round on its way. The two partners can be a
 *  round apart: one may finish before the other's questions are even written. */
export const questionsDone = (s: { participants: MachineParticipant[] }, p: MachineParticipant) =>
  !!p.clarifiedAt && !roundDue(s, p);

/** Both tapped "Show options" (T2), and found the shared view fair (plan-together mode has no fair step). */
const bothAskedForOptions = (s: MachineSession) => both(s, (p) => !!p.wantsOptions && (isPlanMode(s) || !!p.fairAt));

const onlyByLeaving: Guard = () => "only_by_leaving";

const GUARDS: Partial<Record<`${SessionState}>${SessionState}`, Guard>> = {
  // Reached only through Leave (checkTransition lets a session with `left` through).
  ...Object.fromEntries(
    ACTIVE_STATES.filter((x) => x !== "wrap_up").map((x) => [`${x}>closed`, onlyByLeaving]),
  ),
  ...Object.fromEntries(["check_in", "telling", "clarifying", "reviewing_own"].map((x) => [`${x}>wrap_up`, onlyByLeaving])),
  "waiting>check_in": (s, now) =>
    both(s, (p) => !!p.joinedAt && isPresent(p.lastSeenAt, now)) ? null : "both_must_be_here",
  "check_in>telling": (s) => (both(s, (p) => !!p.checkIn) ? null : "both_must_check_in"),
  "telling>clarifying": (s) => (isPlanMode(s) ? "plan_mode" : both(s, (p) => !!p.submittedAt) ? null : "both_must_submit"),
  "telling>shared_review": (s) => (!isPlanMode(s) ? "not_plan_mode" : both(s, (p) => !!p.submittedAt) ? null : "both_must_submit"),
  // After each round comes the offer of more questions, until the last round: one "no" is
  // enough to move on; two "yes" means the next round must be answered (or skipped) first.
  "clarifying>reviewing_own": (s) =>
    !both(s, (p) => questionsDone(s, p)) ? "both_must_answer_or_skip"
    : s.participants.some((p) => p.noMore) || both(s, (p) => (p.moreRounds ?? 0) >= MORE_ROUNDS_MAX) ? null
    : "both_must_decide_on_more",
  "reviewing_own>shared_review": (s) => (both(s, (p) => !!p.ownConfirmedAt) ? null : "both_must_confirm"),
  "shared_review>reviewing_own": (s) =>
    s.participants.some((p) => !p.ownConfirmedAt) ? null : "nobody_reopened_their_summary",
  "shared_review>options_shown": (s) => (bothAskedForOptions(s) ? null : "both_must_ask_for_options"),
  // Once only: after the options, "Write our own plan" comes back here for good.
  "planning>options_shown": (s) => (bothAskedForOptions(s) && !s.optionsAt ? null : "both_must_ask_for_options"),
  // Plan-together mode is lighter: there are no summaries to find fair, so either partner
  // can take the starting point or write their own (T3).
  "shared_review>planning": (s) => (isPlanMode(s) || both(s, (p) => !!p.fairAt) ? null : "both_must_find_it_fair"),
  "shared_review>wrap_up": (s) => (isPlanMode(s) || both(s, (p) => !!p.fairAt) ? null : "both_must_find_it_fair"),
  "options_shown>recommendation_shown": (s) =>
    both(s, (p) => !!p.wantsSuggestion) ? null : "both_must_ask_for_a_suggestion",
  "planning>wrap_up": (s) => (s.planSkipped || both(s, (p) => !!p.planAgreedAt) ? null : "both_must_agree_or_skip"),
  "wrap_up>closed": (s, now) =>
    both(s, (p) => !!p.doneAt) ||
    both(s, (p) => !!p.deleteBoth) ||
    (s.wrapUpAt && now - s.wrapUpAt.getTime() >= WRAP_UP_TIMEOUT_MS)
      ? null
      : "both_must_finish",
};

/** The 2-minute pause timer has run out: no need to tap "I'm ready" any more. */
export const pauseOver = (s: { pause?: { at: Date } }, now = Date.now()) =>
  !!s.pause && now - s.pause.at.getTime() >= COOLDOWN_MS;

/** paused → the state it came from, when both are present and either both tapped
 *  "I'm ready" or the timer ran out. */
const resumeGuard = (to: SessionState): Guard => (s, now) => {
  if (to !== s.prevState) return "can_only_resume_previous_state";
  const over = pauseOver(s, now);
  return both(s, (p) => (over || !!p.readyAt) && isPresent(p.lastSeenAt, now)) ? null : "both_must_be_ready";
};

export type Check = { ok: true } | { ok: false; reason: string };

/** Is s.state → to allowed right now? Checks the table first, then the guard. */
export function checkTransition(s: MachineSession, to: SessionState, now = Date.now()): Check {
  if (!canTransition(s.state, to)) return { ok: false, reason: "illegal_transition" };
  // Leave (T3): either partner can end the session from any active or paused state. Not in
  // wrap_up: a session someone left into wrap-up still waits for the partner's choice.
  if (s.left && (to === "closed" || to === "wrap_up") && s.state !== "wrap_up") return { ok: true };
  const resuming = s.state === "paused" && to !== "closed" && to !== "safety_stop";
  const guard = resuming ? resumeGuard(to) : GUARDS[`${s.state}>${to}`];
  const reason = guard ? guard(s, now) : null;
  return reason ? { ok: false, reason } : { ok: true };
}

/** Transitions the server takes by itself as soon as their guard passes.
 *  (Steps that wait for the AI move when its output is stored: lib/session/store.ts.) */
export const AUTO_ADVANCE: readonly [SessionState, SessionState][] = [
  ["check_in", "telling"],
  ["clarifying", "reviewing_own"],
  ["shared_review", "options_shown"], // both found it fair and both tapped Show options (T2)
  ["options_shown", "recommendation_shown"], // both tapped Suggest one (T2)
  ["planning", "wrap_up"], // both tapped We agree
  ["planning", "options_shown"], // both asked for options after one started the plan (T2)
];

// ---------- Session step (SessionBar / web stepper, DESIGN.md §2) ----------

const STEP: Partial<Record<SessionState, number>> = {
  check_in: 1, telling: 2, clarifying: 3, reviewing_own: 4, shared_review: 5,
  options_shown: 6, recommendation_shown: 6, planning: 6, wrap_up: 6,
};
// Plan-together mode has 4 steps: Check-in, Your ideas, Where ideas meet, Your plan (options are part of it).
const PLAN_STEP: Partial<Record<SessionState, number>> = {
  check_in: 1, telling: 2, shared_review: 3, options_shown: 4, recommendation_shown: 4, planning: 4, wrap_up: 4,
};

export function stepOf(state: SessionState, topicType?: TopicType): number | null {
  return (topicType === "plan" ? PLAN_STEP : STEP)[state] ?? null;
}

// ---------- Other session vocabulary ----------

export const TOPICS = ["disagreement", "decision", "plan", "checkin"] as const;
export type TopicType = (typeof TOPICS)[number];

export const CANCEL_REASONS = ["cancel", "not_now", "timeout"] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number];

/** Why a session is paused: Pause button, check-in cool-down, a partner offline for 2 min,
 *  or the assistant unreachable for 10 min (spec §9.3.4). "leave" is no longer set (Leave
 *  now ends the session, T3); it stays only so older paused sessions still read. */
export const PAUSE_KINDS = ["pause", "cooldown", "leave", "offline", "assistant"] as const;
export type PauseKind = (typeof PAUSE_KINDS)[number];

export const NOTE_MAX = 280;
export const SIDE_MAX = 4000; // "Your side"
export const ANSWER_MAX = 1000; // a clarify answer or an "Explain to the AI" correction
export const SUMMARY_MAX = 1500; // "Edit myself"
export const PLAN_MAX = 2000; // the couple's plan
export const EXPLAIN_REASONS = ["too_strong", "missed_something", "wrong_feeling"] as const;
/** One partner's choice that moves both on (T3: either may step away from the AI):
 *  "Write our own plan", "We'll take it from here", "Skip the plan". */
export const CHOICES = ["plan", "done", "skip_plan", "suggested"] as const; // suggested = "Use this as our plan" (screen 22)
export type Choice = (typeof CHOICES)[number];

export const INPUT_MODES = ["typed", "voice"] as const; // a side typed, or (partly) spoken (DR4, §11)
export const HIGH_TENSION = 4; // check-in 4 (Tense) or 5 (Very tense) → offer a cool-down
/** Wrap-up (§7.3, T5, DR6): nothing is kept unless both choose to keep it. */
export const SAVE_CHOICES = ["none", "save", "remember"] as const;
export type SaveChoice = (typeof SAVE_CHOICES)[number];
