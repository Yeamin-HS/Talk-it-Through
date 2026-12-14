// Session states (spec §7.3). M3 implements the waiting room:
//   waiting → check_in   (both joined and present)
//   waiting → cancelled  (Not now / Cancel / 30-min timeout)
// M4 completes the transition table and guards for the active states.

export const STATES = [
  "waiting", "check_in", "telling", "clarifying", "reviewing_own", "shared_review",
  "options_shown", "recommendation_shown", "planning", "wrap_up", "closed",
  "cancelled", "paused", "safety_stop",
] as const;
export type SessionState = (typeof STATES)[number];

/** States in which the session is still "open" (only one per couple, §7.1). */
export function isOpen(state: SessionState): boolean {
  return state !== "closed" && state !== "cancelled";
}

const TRANSITIONS: Partial<Record<SessionState, readonly SessionState[]>> = {
  waiting: ["check_in", "cancelled"],
};

export function canTransition(from: SessionState, to: SessionState): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export const TOPICS = ["disagreement", "decision", "plan", "checkin"] as const;
export type TopicType = (typeof TOPICS)[number];

export const CANCEL_REASONS = ["cancel", "not_now", "timeout"] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number];

export const WAIT_TIMEOUT_MS = 30 * 60_000; // §7.1
export const NOTE_MAX = 280;
