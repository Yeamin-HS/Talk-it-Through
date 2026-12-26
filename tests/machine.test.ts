// State machine checks (spec §7.3, M4 "Done"): every allowed transition passes
// when its gate is met and fails when it isn't; every other pair is rejected.
// Pure unit test: no server or database.   npm run test:machine
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACTIVE_STATES,
  AUTO_ADVANCE,
  STATES,
  TRANSITIONS,
  WRAP_UP_TIMEOUT_MS,
  canTransition,
  checkTransition,
  isActive,
  isOpen,
  stepOf,
  type MachineParticipant,
  type MachineSession,
  type SessionState,
  QUESTIONS_MAX,
} from "../lib/session/machine.ts";

const NOW = Date.UTC(2026, 11, 14, 12, 0, 0);
const at = (msAgo = 0) => new Date(NOW - msAgo);

/** A participant who has done everything (every gate satisfied). */
const done = (): MachineParticipant => ({
  joinedAt: at(), lastSeenAt: at(1000), checkIn: { rating: 2, at: at() }, submittedAt: at(), clarifiedAt: at(), noMore: true,
  ownConfirmedAt: at(), fairAt: at(), wantsOptions: true, wantsSuggestion: true, planAgreedAt: at(), readyAt: at(), doneAt: at(),
});
/** A participant who has only joined and is present. */
const fresh = (): MachineParticipant => ({ joinedAt: at(), lastSeenAt: at(1000) });

const session = (state: SessionState, p: MachineParticipant[], extra: Partial<MachineSession> = {}): MachineSession => ({
  state, participants: p, ...extra,
});

const allowed = STATES.flatMap((from) => TRANSITIONS[from].map((to) => [from, to] as const));

test("every state has an entry in the table, and terminal states have no way out", () => {
  for (const s of STATES) assert.ok(Array.isArray(TRANSITIONS[s]), s);
  assert.deepEqual(TRANSITIONS.closed, []);
  assert.deepEqual(TRANSITIONS.cancelled, []);
});

test("every allowed transition passes when its gate is met", () => {
  for (const [from, to] of allowed) {
    const p = [done(), done()];
    if (from === "shared_review" && to === "reviewing_own") delete p[1].ownConfirmedAt; // "Something's missing"
    const plan = from === "telling" && to === "shared_review" ? { topicType: "plan" as const } : {};
    // → closed / → wrap_up from the working steps: reached by Leave (T3).
    const left = isActive(from) && from !== "wrap_up" && (to === "closed" || to === "wrap_up") ? { left: { at: at() } } : {};
    const s = session(from, p, from === "paused" ? { prevState: to } : { ...plan, ...left });
    assert.deepEqual(checkTransition(s, to, NOW), { ok: true }, `${from} → ${to}`);
  }
});

test("gated transitions fail while the gate isn't met", () => {
  const ungated = new Set([
    // Pause, Leave and safety stop are always allowed in an active state (T3, §8.7);
    // waiting → cancelled is checked by role in the store; the rest are end states.
    ...ACTIVE_STATES.flatMap((s) => [`${s}>paused`, `${s}>safety_stop`]),
    "waiting>cancelled", "safety_stop>closed", "paused>closed", "paused>safety_stop",
    // Once both found it fair, moving on to options/plan/wrap-up needs no new gate.
    "options_shown>planning", "options_shown>wrap_up", "recommendation_shown>planning", "recommendation_shown>wrap_up",
  ]);
  for (const [from, to] of allowed) {
    const key = `${from}>${to}`;
    if (ungated.has(key)) {
      assert.ok(checkTransition(session(from, [fresh(), fresh()]), to, NOW).ok, `${key} needs no gate`);
      continue;
    }
    // Nothing done yet (not even joined); for "Something's missing", everyone still confirmed.
    const p = from === "shared_review" && to === "reviewing_own" ? [done(), done()] : [{}, {}];
    const s = session(from, p, from === "paused" ? { prevState: to } : {});
    const r = checkTransition(s, to, NOW);
    assert.equal(r.ok, false, `${key} should be gated`);
    assert.ok(!r.ok && r.reason !== "illegal_transition", `${key} reason`);
  }
});

test("a gate needs BOTH partners: one done is not enough", () => {
  const half = (from: SessionState, to: SessionState) => checkTransition(session(from, [done(), fresh()], { prevState: to }), to, NOW).ok;
  for (const [from, to] of [
    ["check_in", "telling"], ["telling", "clarifying"], ["clarifying", "reviewing_own"],
    ["reviewing_own", "shared_review"], ["shared_review", "options_shown"], ["options_shown", "recommendation_shown"],
    ["planning", "wrap_up"], ["wrap_up", "closed"], ["paused", "telling"],
  ] as const) assert.equal(half(from, to), false, `${from} → ${to}`);
});

test("every other pair is rejected as illegal", () => {
  let checked = 0;
  for (const from of STATES) {
    for (const to of STATES) {
      if (TRANSITIONS[from].includes(to)) continue;
      checked++;
      assert.equal(canTransition(from, to), false, `${from} → ${to}`);
      const s = session(from, [done(), done()], { prevState: to });
      assert.deepEqual(checkTransition(s, to, NOW), { ok: false, reason: "illegal_transition" }, `${from} → ${to}`);
    }
  }
  assert.equal(checked, STATES.length ** 2 - allowed.length, "every pair outside the table was checked");
});

test("examples of illegal jumps from the spec's flow", () => {
  for (const [from, to] of [
    ["waiting", "telling"], ["check_in", "shared_review"], ["telling", "options_shown"],
    ["reviewing_own", "options_shown"], ["closed", "waiting"], ["cancelled", "check_in"], ["safety_stop", "check_in"],
  ] as const) assert.equal(canTransition(from, to), false, `${from} → ${to}`);
});

test("waiting → check_in needs both joined AND present (heartbeat < 20 s)", () => {
  assert.ok(checkTransition(session("waiting", [fresh(), fresh()]), "check_in", NOW).ok);
  const away = { joinedAt: at(), lastSeenAt: at(25_000) };
  assert.equal(checkTransition(session("waiting", [fresh(), away]), "check_in", NOW).ok, false);
  assert.equal(checkTransition(session("waiting", [fresh(), { lastSeenAt: at() }]), "check_in", NOW).ok, false);
});

test("clarifying → reviewing_own: one 'no' is enough at either offer; two 'yes' wait for the next round", () => {
  const go = (a: Partial<MachineParticipant>, b: Partial<MachineParticipant>) =>
    checkTransition(session("clarifying", [{ clarifiedAt: at(), ...a }, { clarifiedAt: at(), ...b }]), "reviewing_own", NOW);
  const undecided = { ok: false, reason: "both_must_decide_on_more" };
  const pending = { ok: false, reason: "both_must_answer_or_skip" };
  assert.equal(QUESTIONS_MAX, 10);
  assert.deepEqual(go({}, {}), undecided);
  assert.deepEqual(go({ moreYes: 1 }, {}), undecided);
  assert.deepEqual(go({ moreYes: 1 }, { moreYes: 1 }), pending, "the next round isn't written yet");
  assert.ok(go({ moreYes: 1 }, { noMore: true }).ok);
  assert.deepEqual(go({ noMore: true }, { clarifiedAt: undefined }), pending, "the other is still answering");

  const second = { moreYes: 1, moreRounds: 1 };
  assert.deepEqual(go(second, second), undecided, "the second offer");
  assert.ok(go(second, { ...second, noMore: true }).ok);
  assert.deepEqual(go({ ...second, noMore: true }, { moreYes: 1 }), pending, "a fast 'no' waits for the partner's unwritten round");
  const last = { moreYes: 2, moreRounds: 2 };
  assert.ok(go(last, last).ok, "no third offer");
  assert.deepEqual(go(last, { ...last, clarifiedAt: undefined }), pending);
});

test("paused resumes only to the previous state, with both ready and present", () => {
  const ready = [done(), done()];
  assert.ok(checkTransition(session("paused", ready, { prevState: "telling" }), "telling", NOW).ok);
  assert.equal(checkTransition(session("paused", ready, { prevState: "telling" }), "planning", NOW).ok, false);
  const notReady = [done(), { ...done(), readyAt: undefined }];
  assert.equal(checkTransition(session("paused", notReady, { prevState: "telling" }), "telling", NOW).ok, false);
  const readyButGone = [done(), { ...done(), lastSeenAt: at(30_000) }];
  assert.equal(checkTransition(session("paused", readyButGone, { prevState: "telling" }), "telling", NOW).ok, false);
});

test("paused resumes by itself once the 2 minutes are over, if both are present", () => {
  const go = (msAgo: number, b = fresh(), to: SessionState = "telling") =>
    checkTransition(session("paused", [fresh(), b], { prevState: "telling", pause: { at: at(msAgo) } }), to, NOW).ok;
  assert.equal(go(119_000), false, "not before");
  assert.ok(go(120_000), "nobody tapped I'm ready");
  assert.equal(go(120_000, { ...fresh(), lastSeenAt: at(30_000) }), false, "waits for a partner who is away");
  assert.equal(go(120_000, fresh(), "planning"), false, "only to where they were");
});

test("either partner can pause or leave from every active state (T3)", () => {
  for (const s of ACTIVE_STATES) {
    assert.ok(checkTransition(session(s, [fresh(), fresh()]), "paused", NOW).ok, s);
    assert.ok(checkTransition(session(s, [fresh(), fresh()]), "safety_stop", NOW).ok, s);
  }
  for (const s of ["waiting", "closed", "cancelled", "paused", "safety_stop"] as const) {
    assert.equal(canTransition(s, "paused"), false, s);
  }
});

test("Leave (T3) ends the session from every active or paused state: → closed, or → wrap_up", () => {
  const left = { left: { at: at() } };
  for (const s of [...ACTIVE_STATES.filter((x) => x !== "wrap_up"), "paused"] as const) {
    for (const to of ["closed", "wrap_up"] as const) {
      assert.ok(checkTransition(session(s, [{}, {}], { ...left, prevState: "telling" }), to, NOW).ok, `${s} → ${to} by leaving`);
    }
  }
  // Without a Leave, the early steps can't jump to the end.
  for (const s of ["check_in", "telling", "clarifying", "reviewing_own"] as const) {
    for (const to of ["closed", "wrap_up"] as const) {
      assert.deepEqual(checkTransition(session(s, [done(), done()]), to, NOW), { ok: false, reason: "only_by_leaving" }, `${s} → ${to}`);
    }
  }
  // A session left into wrap-up still waits for the partner (or the 10-minute timeout).
  assert.equal(checkTransition(session("wrap_up", [{ doneAt: at() }, {}], { ...left, wrapUpAt: at() }), "closed", NOW).ok, false);
  for (const s of ["waiting", "closed", "cancelled", "safety_stop"] as const) {
    assert.equal(checkTransition(session(s, [{}, {}], left), "wrap_up", NOW).ok, false, s);
  }
});

test("planning → wrap_up: both agree, or the couple skips the plan", () => {
  assert.ok(checkTransition(session("planning", [fresh(), fresh()], { planSkipped: true }), "wrap_up", NOW).ok);
});

test("wrap_up → closed: both finished, or after the 10-minute timeout", () => {
  assert.ok(checkTransition(session("wrap_up", [fresh(), fresh()], { wrapUpAt: at(WRAP_UP_TIMEOUT_MS) }), "closed", NOW).ok);
  assert.equal(checkTransition(session("wrap_up", [fresh(), fresh()], { wrapUpAt: at(60_000) }), "closed", NOW).ok, false);
});

test("wrap_up → closed when both tap Delete for both; one tap is not enough (§8.4)", () => {
  const asked = (): MachineParticipant => ({ ...fresh(), deleteBoth: true });
  assert.ok(checkTransition(session("wrap_up", [asked(), asked()], { wrapUpAt: at() }), "closed", NOW).ok);
  assert.equal(checkTransition(session("wrap_up", [asked(), fresh()], { wrapUpAt: at() }), "closed", NOW).ok, false);
});

test("a safety stop can happen while paused, without anyone being ready (§8.7)", () => {
  assert.ok(checkTransition(session("paused", [{}, {}], { prevState: "telling" }), "safety_stop", NOW).ok);
});

test("plan-together mode: ideas → where they meet → plan, without the summary steps or a fair gate", () => {
  const both = [done(), done()];
  const plan = { topicType: "plan" as const };
  assert.ok(checkTransition(session("telling", both, plan), "shared_review", NOW).ok);
  assert.equal(checkTransition(session("telling", both, plan), "clarifying", NOW).ok, false, "no clarifying in plan mode");
  assert.equal(checkTransition(session("telling", both), "shared_review", NOW).ok, false, "only in plan mode");
  assert.equal(checkTransition(session("telling", [done(), fresh()], plan), "shared_review", NOW).ok, false, "both lists first");
  assert.ok(checkTransition(session("shared_review", [fresh(), fresh()], plan), "planning", NOW).ok, "either partner, no fair gate");
  const asked = { ...fresh(), wantsOptions: true };
  assert.ok(checkTransition(session("shared_review", [asked, asked], plan), "options_shown", NOW).ok, "options without a fair gate");
  assert.equal(checkTransition(session("shared_review", [asked, fresh()], plan), "options_shown", NOW).ok, false, "but still both (T2)");
  assert.deepEqual(["check_in", "telling", "shared_review", "options_shown", "planning", "wrap_up"].map((x) => stepOf(x as SessionState, "plan")), [1, 2, 3, 4, 4, 4]);
});

test("options can still be asked for while planning (both, T2), once only", () => {
  const go = (p: MachineParticipant[], extra = {}) => checkTransition(session("planning", p, extra), "options_shown", NOW).ok;
  assert.ok(go([done(), done()]));
  assert.equal(go([done(), { ...done(), wantsOptions: undefined }]), false, "one tap is not enough");
  assert.equal(go([done(), done()], { optionsAt: at() }), false, "no bouncing back after the options");
});

test("auto-advance rules are legal transitions", () => {
  for (const [from, to] of AUTO_ADVANCE) assert.ok(canTransition(from, to), `${from} → ${to}`);
});

test("helpers: open/active states and the six steps", () => {
  assert.deepEqual(STATES.filter((s) => !isOpen(s)), ["closed", "cancelled", "safety_stop"]);
  assert.deepEqual(STATES.filter(isActive), [...ACTIVE_STATES]);
  assert.deepEqual(ACTIVE_STATES.map((x) => stepOf(x)), [1, 2, 3, 4, 5, 6, 6, 6, 6]);
  assert.equal(stepOf("paused"), null);
});
