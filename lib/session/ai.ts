// The AI steps of a session (spec §7.3, §9). Server-only.
//
// What the AI still has to do is derived from the session (nextAiJob). Routes
// call kickAi() after answering, and the work runs after the response is sent
// (next/server `after`), so nobody waits on a long request. A lock on the
// session document makes sure only one worker runs at a time.
//
// If the assistant can't be reached (LlmUnavailable), the session keeps its state
// and both partners see the "short break" message; we try again every 60 s,
// and after 10 minutes the session pauses (§9.3.2, §9.3.4). Input is already
// saved before any AI call (§9.3.1).
import { after } from "next/server";
import type { ObjectId } from "mongodb";
import { getCollection } from "@/lib/db";
import type { Role, UserDoc } from "@/lib/auth";
import { LlmUnavailable, callLLM } from "@/lib/llm/provider";
import { overlapsPrivate } from "@/lib/llm/overlap";
import type { InsightsOut, OptionOut, OverlapOut, SuggestionOut } from "@/lib/llm/schemas";
import type { Reader, SharedInput } from "@/lib/llm/prompts";
import { logEvent } from "@/lib/log/events";
import { screenText } from "@/lib/safety/keywords";
import { ACTIVE_STATES, AI_GIVE_UP_MS, AI_RETRY_MS, QUESTIONS_MAX, QUESTION_ROUNDS, roundDue, isActive, isPlanMode } from "./machine";
import * as content from "./content";
import {
  getSession, pauseSession, refresh, rememberedSession, safetyStop, type AiBreak, type Participant, type SessionDoc,
} from "./store";

const LOCK_MS = 5 * 60_000; // longer than one job with all its retries
const MAX_JOBS_PER_RUN = 6;

export type AiJob =
  | { kind: "check" | "clarify" | "clarify_more" | "summarize" | "rewrite"; i: number }
  | { kind: "shared_view" }
  | { kind: "overlap" }
  | { kind: "options" }
  | { kind: "recommend" };

/** What the AI has to do next for this session, or null. Pure. */
export function nextAiJob(s: SessionDoc): AiJob | null {
  const ps = s.participants;
  // §8.7, §9.3.3: every submitted entry gets its safety check (entry_check) before the
  // AI does anything else, even while paused. Nothing moves past telling until it has.
  if (isActive(s.state) || s.state === "paused") {
    const i = ps.findIndex((p) => p.checkDueAt);
    if (i >= 0) return { kind: "check", i };
  }
  if (!isActive(s.state)) return null;
  const both = ps.length === 2 && ps.every((p) => p.submittedAt);
  // Plan-together mode: once both lists are in (and checked), one plan_overlap call. No questions or
  // summaries; options and a suggestion only if both ask (below).
  if (isPlanMode(s) && s.state === "telling") return both && !s.sharedAt ? { kind: "overlap" } : null;
  if (s.state === "telling" && both) {
    // DR1: no AI output until both have shared their side.
    const i = ps.findIndex((p) => p.questionCount === undefined);
    if (i >= 0) return { kind: "clarify", i };
  }
  if (s.state === "clarifying") {
    const i = ps.findIndex((p) => roundDue(s, p));
    if (i >= 0) return { kind: "clarify_more", i };
  }
  if (s.state === "reviewing_own") {
    // Not before: the couple may still ask for more questions, and the summary must use every answer.
    const n = ps.findIndex((p) => !p.summaryAt);
    if (n >= 0) return { kind: "summarize", i: n };
    const i = ps.findIndex((p) => p.rewriting);
    if (i >= 0) return { kind: "rewrite", i };
    if (ps.every((p) => p.ownConfirmedAt) && !s.sharedAt) return { kind: "shared_view" };
  }
  // T2: these states are only reached when both asked.
  if (s.state === "options_shown" && !s.optionsAt) return { kind: "options" };
  if (s.state === "recommendation_shown" && !s.suggestionAt) return { kind: "recommend" };
  return null;
}

export type AiStatus = { status: "idle" | "working" | "break"; nextAt: string | null; attempt: number };

/** What both partners see about the assistant (no content). */
export function aiStatus(s: SessionDoc): AiStatus {
  if (!nextAiJob(s)) return { status: "idle", nextAt: null, attempt: 0 };
  const brk = s.ai?.brk;
  if (brk) return { status: "break", nextAt: brk.nextAt.toISOString(), attempt: brk.attempt };
  return { status: "working", nextAt: null, attempt: 0 };
}

/** Starts the worker after the response, if there is work and nobody is on it. */
export function kickAi(s: SessionDoc) {
  const now = Date.now();
  if (!nextAiJob(s)) return;
  if (s.ai?.lockUntil && s.ai.lockUntil.getTime() > now) return;
  if (s.ai?.brk && s.ai.brk.nextAt.getTime() > now) return;
  after(() => runAiWork(s._id));
}

const sessions = () => getCollection<SessionDoc>("sessions");

async function lock(id: ObjectId): Promise<SessionDoc | null> {
  const now = new Date();
  return (await sessions()).findOneAndUpdate(
    {
      _id: id,
      state: { $in: [...ACTIVE_STATES, "paused"] },
      $and: [
        { $or: [{ "ai.lockUntil": { $exists: false } }, { "ai.lockUntil": { $lte: now } }] },
        { $or: [{ "ai.brk": { $exists: false } }, { "ai.brk.nextAt": { $lte: now } }] },
      ],
    },
    { $set: { "ai.lockUntil": new Date(now.getTime() + LOCK_MS) } },
    { returnDocument: "after" },
  );
}

/** Releases the lock; bumps version so both clients pick up the result. */
async function unlock(id: ObjectId, brk: AiBreak | null) {
  await (await sessions()).updateOne(
    { _id: id },
    brk
      ? { $set: { "ai.brk": brk }, $unset: { "ai.lockUntil": "" }, $inc: { version: 1 } }
      : { $unset: { "ai.lockUntil": "", "ai.brk": "" }, $inc: { version: 1 } },
  );
}

export async function runAiWork(id: ObjectId): Promise<void> {
  for (let n = 0; n < MAX_JOBS_PER_RUN; n++) {
    const s = await lock(id);
    if (!s) return; // someone else is working, or nothing is active
    const job = nextAiJob(s);
    if (!job) {
      await (await sessions()).updateOne({ _id: id }, { $unset: { "ai.lockUntil": "" } });
      return;
    }
    try {
      await doJob(s, job);
      await unlock(id, null);
    } catch (err) {
      if (!(err instanceof LlmUnavailable)) console.error("AI job failed:", job.kind, err instanceof Error ? err.message : "error");
      await onFailure(s, job);
      return;
    }
    const fresh = await getSession(id);
    if (fresh) await refresh(fresh); // e.g. telling → clarifying, reviewing_own → shared_review
  }
}

/** The shared break: retry every 60 s; after 10 minutes, pause the session (§9.3). */
async function onFailure(s: SessionDoc, job: AiJob) {
  // §9.3.3: safety is never skipped silently. The AI can't check this entry, so the local
  // keyword screen does; a cue stops the session as usual. Otherwise we wait and retry.
  if (job.kind === "check") {
    const p = s.participants[job.i];
    const { texts } = await content.uncheckedTexts(s._id, p.userId, p.checkedUpTo);
    if (texts.some((t) => screenText(t) !== "none")) {
      await unlock(s._id, null);
      await safetyStop(s, p.userId, "keywords");
      return;
    }
  }
  const now = Date.now();
  const since = s.ai?.brk?.since ?? new Date(now);
  if (now - since.getTime() < AI_GIVE_UP_MS) {
    await unlock(s._id, { since, attempt: (s.ai?.brk?.attempt ?? 0) + 1, nextAt: new Date(now + AI_RETRY_MS) });
    return;
  }
  await unlock(s._id, null);
  const cur = await getSession(s._id);
  if (cur && isActive(cur.state)) await pauseSession(cur, cur.startedBy, "assistant");
  await logEvent("llm_unavailable", { sessionId: s._id, coupleId: s.coupleId }, { job: job.kind, minutes: AI_GIVE_UP_MS / 60_000 });
}

// ---------- The jobs ----------

type People = Map<string, { reader: Reader; name: string }>;

async function people(s: SessionDoc): Promise<People> {
  const list = await (await getCollection<UserDoc>("users"))
    .find({ coupleId: s.coupleId }, { projection: { settings: 1, displayLabel: 1, role: 1 } })
    .toArray();
  return new Map(
    list.map((u) => [
      u._id.toHexString(),
      {
        reader: { language: u.settings?.outputLanguage ?? "mixed", tone: u.settings?.tone ?? "friend" },
        name: u.displayLabel ?? `Partner ${u.role}`,
      },
    ]),
  );
}

const REASONS: Record<string, string> = {
  too_strong: "it is too strong",
  missed_something: "it missed something",
  wrong_feeling: "it got a feeling wrong",
};

/** Sets fields on one participant (no state filter: the result is kept even if
 *  the session was paused meanwhile; the move happens on resume). */
async function setParticipant(s: SessionDoc, i: number, set: Partial<Participant>, unset: (keyof Participant)[] = []) {
  await (await sessions()).updateOne(
    { _id: s._id, [`participants.${i}.userId`]: s.participants[i].userId },
    {
      ...(Object.keys(set).length && { $set: Object.fromEntries(Object.entries(set).map(([k, v]) => [`participants.${i}.${k}`, v])) }),
      ...(unset.length && { $unset: Object.fromEntries(unset.map((k) => [`participants.${i}.${k}`, ""])) }),
    },
  );
}

/** Every question this partner was asked, with their own answer (null = skipped). */
async function answered(s: SessionDoc, p: Participant) {
  const questions = await content.myQuestions(s._id, p.userId);
  const answers = await content.myEntries(s._id, p.userId, "clarify_answer");
  return questions.map((q, n) => ({ question: q.text, answer: answers.find((a) => a.index === n)?.text ?? null }));
}

async function doJob(s: SessionDoc, job: AiJob) {
  if (job.kind === "check") return check(s, job.i);
  const who = await people(s);
  const topic = s.topicType;

  if (job.kind === "shared_view") return sharedView(s, who);
  if (job.kind === "overlap") return ideaOverlap(s, who);
  if (job.kind === "options") return options(s, who);
  if (job.kind === "recommend") return recommend(s, who);

  const p = s.participants[job.i];
  const me = who.get(p.userId.toHexString())!;
  const ctx = { sessionId: s._id, coupleId: s.coupleId, role: p.role };
  const privates = () => content.myPrivateTexts(s._id, p.userId);

  if (job.kind === "clarify") {
    const side = (await content.mySide(s._id, p.userId)) ?? "";
    const out = await callLLM("clarify", { topic, side, reader: me.reader }, ctx);
    await content.addEntry(s._id, p.userId, { kind: "clarify_questions", questions: out.questions });
    await setParticipant(s, job.i, { questionCount: out.questions.length, ...(!out.questions.length && { clarifiedAt: new Date() }) });
    return;
  }

  if (job.kind === "clarify_more") {
    // The model keeps no memory between calls: it gets the whole side and every earlier
    // question and answer again. Only this partner's own, never the other's (§8.1).
    const side = (await content.mySide(s._id, p.userId)) ?? "";
    const round = (p.moreRounds ?? 0) + 1;
    const asked = p.questionCount ?? 0;
    const count = Math.min(QUESTION_ROUNDS[round], QUESTIONS_MAX - asked);
    const out = await callLLM("clarify_more", { topic, side, answers: await answered(s, p), count, reader: me.reader }, ctx);
    const questions = out.questions.slice(0, count);
    await content.addEntry(s._id, p.userId, { kind: "clarify_questions", questions, more: round });
    await setParticipant(s, job.i, { moreRounds: round, questionCount: asked + questions.length }, questions.length ? ["clarifiedAt"] : []);
    return;
  }

  if (job.kind === "summarize") {
    const side = (await content.mySide(s._id, p.userId)) ?? "";
    const aboutMe = (await (await getCollection<{ userId: ObjectId; notes?: string }>("aboutMe")).findOne({ userId: p.userId }))?.notes;
    const input = {
      topic,
      side,
      answers: await answered(s, p),
      ...(aboutMe && { aboutMe }),
      reader: me.reader,
    };
    let out = await callLLM("summarize_own", input, ctx);
    // §8.2: once confirmed, the summary is shown to the partner; don't let it repeat the raw side.
    if (overlapsPrivate([out.summary], await privates())) out = await callLLM("summarize_own", input, ctx);
    await content.putSummary(s._id, p.userId, out);
    await setParticipant(s, job.i, { summaryAt: new Date() });
    return;
  }

  // rewrite ("Explain to the AI")
  const current = await content.mySummary(s._id, p.userId);
  const explain = (await content.myEntries(s._id, p.userId, "explain")).at(-1);
  if (current && explain) {
    const input = {
      topic,
      summary: { summary: current.summary, keyFeelings: current.keyFeelings, keyNeeds: current.keyNeeds },
      explain: explain.text,
      reasons: explain.reasons.map((r) => REASONS[r] ?? r),
      reader: me.reader,
    };
    let out = await callLLM("rewrite_own", input, ctx);
    if (overlapsPrivate([out.summary], await privates())) out = await callLLM("rewrite_own", input, ctx);
    await content.rewriteSummary(s._id, p.userId, out);
  }
  await setParticipant(s, job.i, {}, ["rewriting"]);
}

/** entry_check (heat + safety in one call, §9.2) on this partner's entries since the last
 *  check: a side, all clarify answers of a round at once, or an "Explain to the AI" correction. */
async function check(s: SessionDoc, i: number) {
  const p = s.participants[i];
  const due = p.checkDueAt;
  const ctx = { sessionId: s._id, coupleId: s.coupleId, role: p.role };
  const { texts, upTo } = await content.uncheckedTexts(s._id, p.userId, p.checkedUpTo);
  // All answers skipped → nothing to check, no call.
  const out = texts.length ? await callLLM("entry_check", { text: texts.join("\n\n") }, ctx) : null;
  if (out && out.flag !== "none") {
    await safetyStop(s, p.userId, "ai");
    return;
  }
  const heat = out?.heat === "high";
  const at = `participants.${i}`;
  const set = { ...(upTo && { [`${at}.checkedUpTo`]: upTo }), ...(heat && { [`${at}.heatAt`]: new Date() }) };
  if (Object.keys(set).length) await (await sessions()).updateOne({ _id: s._id, [`${at}.userId`]: p.userId }, { $set: set });
  // Only clear the flag if no newer entry came in meanwhile (that one gets its own check).
  await (await sessions()).updateOne({ _id: s._id, [`${at}.checkDueAt`]: due }, { $unset: { [`${at}.checkDueAt`]: "" } });
  if (heat) await logEvent("heat_suggested", ctx);
}

const texts = (v: InsightsOut | undefined) => (v ? [...v.agree, ...v.differ, ...v.misunderstandings] : []);
const withoutOverlap = (v: InsightsOut, privates: string[]): InsightsOut => {
  const keep = (list: string[]) => list.filter((t) => !overlapsPrivate([t], privates));
  return { agree: keep(v.agree), differ: keep(v.differ), misunderstandings: keep(v.misunderstandings) };
};

/** T5 / G12: the latest session both chose to remember (none once either forgot or
 *  deleted it), as background for the shared steps. Logged without content. */
async function memoryFor(s: SessionDoc, who: People, step: string): Promise<string | undefined> {
  const r = await rememberedSession(s.coupleId, s._id);
  if (!r?.closedAt) return undefined;
  const name = (role: "A" | "B") => who.get(s.participants.find((p) => p.role === role)!.userId.toHexString())!.name;
  const text = await content.rememberedText(r._id, { A: name("A"), B: name("B") }, r.closedAt);
  if (!text) return undefined;
  await logEvent("memory_used", { sessionId: s._id, coupleId: s.coupleId }, { step });
  return text;
}

/** shared_view gets both CONFIRMED summaries only (spec §9.5). */
async function sharedView(s: SessionDoc, who: People) {
  const a = s.participants.find((p) => p.role === "A")!;
  const b = s.participants.find((p) => p.role === "B")!;
  const sums = await content.confirmedSummaries(s._id, a.userId, b.userId);
  if (!sums) return; // someone reopened their summary meanwhile

  const pa = who.get(a.userId.toHexString())!;
  const pb = who.get(b.userId.toHexString())!;
  const input = {
    topic: s.topicType,
    a: { name: pa.name, summary: sums.A.summary, reader: pa.reader },
    b: { name: pb.name, summary: sums.B.summary, reader: pb.reader },
    memory: await memoryFor(s, who, "shared_view"),
  };
  const ctx = { sessionId: s._id, coupleId: s.coupleId };
  // §8.2: regenerate if the shared text repeats a private entry word for word (8+ words).
  const privates = [...(await content.myPrivateTexts(s._id, a.userId)), ...(await content.myPrivateTexts(s._id, b.userId))];
  let out = await callLLM("shared_view", input, ctx);
  for (let tries = 1; tries < 3 && overlapsPrivate([...texts(out.forA), ...texts(out.forB)], privates); tries++) {
    out = await callLLM("shared_view", input, ctx);
  }
  const forA = withoutOverlap(out.forA, privates);
  const forB = out.forB && withoutOverlap(out.forB, privates);

  await content.putSharedView(s._id, sums, forA, forB);
  const ok = await (await sessions()).updateOne(
    {
      _id: s._id,
      $or: [{ state: "reviewing_own" }, { state: "paused", prevState: "reviewing_own" }],
      "participants.0.ownConfirmedAt": { $exists: true },
      "participants.1.ownConfirmedAt": { $exists: true },
    },
    { $set: { sharedAt: new Date() } },
  );
  if (!ok.modifiedCount) await content.deleteSharedView(s._id); // a summary was reopened meanwhile
}

// ---------- Plan-together mode (M10, screen 22) ----------

const overlapTexts = (o?: OverlapOut) => (o ? [o.title, ...o.overlaps, ...o.differences.map((d) => d.idea), o.suggestedPlan] : []);
const FALLBACK_PLAN = "Start with the ideas you both listed, then add one idea from each of you.";

/** Both private idea lists → what both listed, what only one listed, and a starting plan.
 *  Shown to both, so §8.2 applies: regenerate if it repeats a list word for word (8+ words),
 *  then drop any item that still does. */
async function ideaOverlap(s: SessionDoc, who: People) {
  const a = s.participants.find((p) => p.role === "A")!;
  const b = s.participants.find((p) => p.role === "B")!;
  const pa = who.get(a.userId.toHexString())!;
  const pb = who.get(b.userId.toHexString())!;
  const ideas = await content.bothIdeas(s._id, a.userId, b.userId);
  const input = {
    topic: s.topicType,
    a: { name: pa.name, ideas: ideas.A, reader: pa.reader },
    b: { name: pb.name, ideas: ideas.B, reader: pb.reader },
    memory: await memoryFor(s, who, "plan_overlap"),
  };
  const ctx = { sessionId: s._id, coupleId: s.coupleId };
  const privates = await allPrivateTexts(s);
  let out = await callLLM("plan_overlap", input, ctx);
  for (let tries = 1; tries < 3 && overlapsPrivate([...overlapTexts(out.forA), ...overlapTexts(out.forB)], privates); tries++) {
    out = await callLLM("plan_overlap", input, ctx);
  }
  const clean = (o: OverlapOut): OverlapOut => {
    const ok = (t: string) => !overlapsPrivate([t], privates);
    return {
      title: ok(o.title) ? o.title : "",
      overlaps: o.overlaps.filter(ok),
      differences: o.differences.filter((d) => ok(d.idea)),
      suggestedPlan: ok(o.suggestedPlan) ? o.suggestedPlan : FALLBACK_PLAN,
    };
  };
  await content.putIdeaOverlap(s._id, clean(out.forA), out.forB && clean(out.forB));
  await (await sessions()).updateOne(
    { _id: s._id, $or: [{ state: "telling" }, { state: "paused", prevState: "telling" }] },
    { $set: { sharedAt: new Date() } },
  );
}

// ---------- Options and suggestion (M7): input is what both already saw only (spec §9.5) ----------

async function sharedInput(s: SessionDoc, who: People, step: string): Promise<SharedInput | null> {
  const a = s.participants.find((p) => p.role === "A")!;
  const b = s.participants.find((p) => p.role === "B")!;
  const pa = who.get(a.userId.toHexString())!;
  const pb = who.get(b.userId.toHexString())!;
  if (isPlanMode(s)) {
    // Where the ideas meet, which both already saw; never the private lists themselves.
    const o = await content.readIdeaOverlap(s._id, "A");
    if (!o) return null;
    const only = (role: Role) => o.differences.filter((d) => d.from === role).map((d) => d.idea);
    return {
      topic: s.topicType,
      a: { name: pa.name, summary: "", reader: pa.reader },
      b: { name: pb.name, summary: "", reader: pb.reader },
      insights: { agree: [], differ: [], misunderstandings: [] },
      ideas: { both: o.overlaps, onlyA: only("A"), onlyB: only("B"), startingPoint: o.suggestedPlan },
      memory: await memoryFor(s, who, step),
    };
  }
  const v = await content.sharedViewDoc(s._id);
  if (!v) return null;
  return {
    topic: s.topicType,
    a: { name: pa.name, summary: v.confirmedSummaries.A, reader: pa.reader },
    b: { name: pb.name, summary: v.confirmedSummaries.B, reader: pb.reader },
    insights: { agree: v.agree, differ: v.differ, misunderstandings: v.misunderstandings },
    memory: await memoryFor(s, who, step),
  };
}

async function allPrivateTexts(s: SessionDoc): Promise<string[]> {
  const lists = await Promise.all(s.participants.map((p) => content.myPrivateTexts(s._id, p.userId)));
  return lists.flat();
}

const optionTexts = (list: OptionOut[] | undefined) => (list ?? []).flatMap((o) => [o.title, o.why, o.asksOfA, o.asksOfB]);
const suggestionTexts = (x: SuggestionOut | undefined) => (x ? [x.suggestion, x.reasoning, x.caveats] : []);

async function options(s: SessionDoc, who: People) {
  const input = await sharedInput(s, who, "options");
  if (!input) return;
  const ctx = { sessionId: s._id, coupleId: s.coupleId };
  const privates = await allPrivateTexts(s);
  // §8.2: regenerate if an option repeats a private entry word for word; drop any that still do.
  let out = await callLLM("options", input, ctx);
  for (let tries = 1; tries < 3 && overlapsPrivate([...optionTexts(out.forA.options), ...optionTexts(out.forB?.options)], privates); tries++) {
    out = await callLLM("options", input, ctx);
  }
  const clean = (list: OptionOut[]) => list.filter((o) => !overlapsPrivate(optionTexts([o]), privates));
  await content.putOptions(s._id, clean(out.forA.options), out.forB && clean(out.forB.options));
  await (await sessions()).updateOne({ _id: s._id }, { $set: { optionsAt: new Date() } });
}

async function recommend(s: SessionDoc, who: People) {
  const input = await sharedInput(s, who, "recommend");
  const set = await content.optionSetDoc(s._id);
  if (!input || !set) return;
  const ctx = { sessionId: s._id, coupleId: s.coupleId };
  const privates = await allPrivateTexts(s);
  const req = { ...input, options: set.options };
  let out = await callLLM("recommend", req, ctx);
  if (overlapsPrivate([...suggestionTexts(out.forA), ...suggestionTexts(out.forB)], privates)) out = await callLLM("recommend", req, ctx);
  await content.putSuggestion(s._id, out.forA, out.forB);
  await (await sessions()).updateOne({ _id: s._id }, { $set: { suggestionAt: new Date() } });
}
