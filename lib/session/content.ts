// Session content (spec §7.4, §8). Server-only. This is the only module that
// reads or writes content collections:
//  - private (author-only): every read takes the author's id and filters on it (§8.1)
//  - shared: written only after both partners pass the gate
// Every document gets purgeAfter = now + 24 h (TTL safety net, §8.3).
import type { ObjectId } from "mongodb";
import { getCollection } from "@/lib/db";
import type { Role } from "@/lib/auth";
import { MongoServerError } from "mongodb";
import type { InsightsOut, OptionOut, OverlapOut, OwnSummaryOut, SuggestionOut } from "@/lib/llm/schemas";

const PURGE_MS = 24 * 60 * 60_000;
const purgeAfter = () => new Date(Date.now() + PURGE_MS);

export type Question = { text: string; replies: string[] };

/** kind: side | ideas (plan-together mode) | clarify_questions (the AI's questions, shown only to the side's author)
 *  | clarify_answer (null text = skipped) | explain ("Explain to the AI" correction). */
type EntryBody =
  | { kind: "side"; text: string; inputMode: "typed" | "voice" }
  | { kind: "ideas"; text: string; inputMode: "typed" | "voice" }
  | { kind: "clarify_questions"; questions: Question[]; more?: number } // more = which follow-up round (1, 2); none = the first questions
  | { kind: "clarify_answer"; index: number; text: string | null }
  | { kind: "explain"; text: string; reasons: string[] };
type EntryDoc = { sessionId: ObjectId; authorId: ObjectId; createdAt: Date; purgeAfter: Date } & EntryBody;
type Kind = EntryBody["kind"];
type EntryOf<K extends Kind> = Extract<EntryDoc, { kind: K }>;

export interface SummaryDoc extends OwnSummaryOut {
  sessionId: ObjectId;
  authorId: ObjectId;
  edited: boolean; // T1: content-free marker in the shared view
  rewriteCount: number;
  confirmedAt?: Date;
  purgeAfter: Date;
}

export interface SharedViewDoc extends InsightsOut {
  sessionId: ObjectId;
  confirmedSummaries: { A: string; B: string; editedA: boolean; editedB: boolean };
  forB?: InsightsOut; // B's own output language / tone, when it differs from A's (DR8)
  createdAt: Date;
  purgeAfter: Date;
}

/** Options and the suggestion (shared: both asked for them, T2). */
export interface OptionSetDoc {
  sessionId: ObjectId;
  options: OptionOut[]; // A's output language / tone
  forB?: OptionOut[]; // B's, when B's settings differ (DR8)
  suggestion?: SuggestionOut;
  suggestionForB?: SuggestionOut;
  createdAt: Date;
  purgeAfter: Date;
}

/** Plan-together mode (screen 22): where both idea lists meet, in the AI's words (shared). */
export interface IdeaOverlapDoc {
  sessionId: ObjectId;
  overlap: OverlapOut; // A's output language / tone
  forB?: OverlapOut; // B's, when B's settings differ (DR8)
  createdAt: Date;
  purgeAfter: Date;
}

/** The couple's own plan (shared; both can edit). `rev` stops one edit silently
 *  overwriting the other's: a write must name the revision it was based on. */
export interface PlanDoc {
  sessionId: ObjectId;
  text: string;
  rev: number;
  updatedBy?: Role;
  tidied?: boolean; // the last change was "Tidy the wording"
  updatedAt: Date;
  purgeAfter: Date;
}

const entries = () => getCollection<EntryDoc>("privateEntries");
const summaries = () => getCollection<SummaryDoc>("privateSummaries");
const shared = () => getCollection<SharedViewDoc>("sharedViews");

// ---------- Private entries (author-only) ----------

export async function addEntry(sessionId: ObjectId, authorId: ObjectId, entry: EntryBody) {
  const doc: EntryDoc = { ...entry, sessionId, authorId, createdAt: new Date(), purgeAfter: purgeAfter() };
  await (await entries()).insertOne(doc);
}

export async function myEntries<K extends Kind>(sessionId: ObjectId, authorId: ObjectId, kind: K): Promise<EntryOf<K>[]> {
  const list = await (await entries()).find({ sessionId, authorId, kind }).sort({ createdAt: 1 }).toArray();
  return list as unknown as EntryOf<K>[];
}

export async function mySide(sessionId: ObjectId, authorId: ObjectId): Promise<string | null> {
  return (await myEntries(sessionId, authorId, "side")).at(-1)?.text ?? null;
}

/** The AI's questions to this author: the first round, then the follow-up rounds. The latest entry
 *  of each round counts, so a retried AI job can't add a round twice. */
export async function myQuestions(sessionId: ObjectId, authorId: ObjectId): Promise<Question[]> {
  const byRound: Question[][] = [];
  for (const e of await myEntries(sessionId, authorId, "clarify_questions")) byRound[Number(e.more ?? 0)] = e.questions;
  return byRound.flat();
}

/** Every private text this author wrote in the session (for the §8.2 overlap check). */
export async function myPrivateTexts(sessionId: ObjectId, authorId: ObjectId): Promise<string[]> {
  const list = await (await entries()).find({ sessionId, authorId, kind: { $in: ["side", "ideas", "clarify_answer", "explain"] } }).toArray();
  return list.flatMap((e) => ("text" in e && e.text ? [e.text] : []));
}

// ---------- Own summaries (author-only) ----------

export async function mySummary(sessionId: ObjectId, authorId: ObjectId): Promise<SummaryDoc | null> {
  return (await summaries()).findOne({ sessionId, authorId });
}

/** A new AI summary (summarize_own) replaces any earlier one. */
export async function putSummary(sessionId: ObjectId, authorId: ObjectId, s: OwnSummaryOut) {
  await (await summaries()).updateOne(
    { sessionId, authorId },
    {
      $set: { summary: s.summary, keyFeelings: s.keyFeelings, keyNeeds: s.keyNeeds, edited: false, rewriteCount: 0, purgeAfter: purgeAfter() },
      $unset: { confirmedAt: "" },
    },
    { upsert: true },
  );
}

/** rewrite_own result ("Explain to the AI"): marks the summary edited. */
export async function rewriteSummary(sessionId: ObjectId, authorId: ObjectId, s: OwnSummaryOut) {
  await (await summaries()).updateOne(
    { sessionId, authorId },
    { $set: { summary: s.summary, keyFeelings: s.keyFeelings, keyNeeds: s.keyNeeds, edited: true }, $inc: { rewriteCount: 1 } },
  );
}

/** "Edit myself": the author's own wording. */
export async function editSummaryText(sessionId: ObjectId, authorId: ObjectId, text: string) {
  await (await summaries()).updateOne({ sessionId, authorId }, { $set: { summary: text, edited: true } });
}

export async function setSummaryConfirmed(sessionId: ObjectId, authorId: ObjectId, confirmed: boolean) {
  await (await summaries()).updateOne(
    { sessionId, authorId },
    confirmed ? { $set: { confirmedAt: new Date() } } : { $unset: { confirmedAt: "" } },
  );
}

/** Both confirmed summaries, for the shared_view step only (it runs after both confirm). */
export async function confirmedSummaries(sessionId: ObjectId, a: ObjectId, b: ObjectId) {
  const [sa, sb] = await Promise.all([mySummary(sessionId, a), mySummary(sessionId, b)]);
  return sa?.confirmedAt && sb?.confirmedAt ? { A: sa, B: sb } : null;
}

// ---------- Shared view (both, after both confirm) ----------

export async function putSharedView(
  sessionId: ObjectId,
  sums: { A: SummaryDoc; B: SummaryDoc },
  forA: InsightsOut,
  forB?: InsightsOut,
) {
  const doc: SharedViewDoc = {
    sessionId,
    confirmedSummaries: { A: sums.A.summary, B: sums.B.summary, editedA: sums.A.edited, editedB: sums.B.edited },
    agree: forA.agree,
    differ: forA.differ,
    misunderstandings: forA.misunderstandings,
    ...(forB && { forB }),
    createdAt: new Date(),
    purgeAfter: purgeAfter(),
  };
  await (await shared()).replaceOne({ sessionId }, doc, { upsert: true });
}

/** The shared view as `role` reads it (their own output language, DR8). */
export async function readSharedView(sessionId: ObjectId, role: Role) {
  const v = await (await shared()).findOne({ sessionId });
  if (!v) return null;
  const ins = role === "B" && v.forB ? v.forB : v;
  return {
    summaries: v.confirmedSummaries,
    agree: ins.agree,
    differ: ins.differ,
    misunderstandings: ins.misunderstandings,
  };
}

export async function deleteSharedView(sessionId: ObjectId) {
  await (await shared()).deleteOne({ sessionId });
}

/** The stored shared view (for the options / recommend steps). */
export async function sharedViewDoc(sessionId: ObjectId) {
  return (await shared()).findOne({ sessionId });
}

// ---------- Options and suggestion (both asked) ----------

const optionSets = () => getCollection<OptionSetDoc>("optionSets");

export async function putOptions(sessionId: ObjectId, forA: OptionOut[], forB?: OptionOut[]) {
  await (await optionSets()).replaceOne(
    { sessionId },
    { sessionId, options: forA, ...(forB && { forB }), createdAt: new Date(), purgeAfter: purgeAfter() },
    { upsert: true },
  );
}

export async function putSuggestion(sessionId: ObjectId, forA: SuggestionOut, forB?: SuggestionOut) {
  await (await optionSets()).updateOne({ sessionId }, { $set: { suggestion: forA, ...(forB && { suggestionForB: forB }) } });
}

export async function optionSetDoc(sessionId: ObjectId) {
  return (await optionSets()).findOne({ sessionId });
}

/** Options (and the suggestion, if any) as `role` reads them. */
export async function readOptions(sessionId: ObjectId, role: Role) {
  const o = await optionSetDoc(sessionId);
  if (!o) return null;
  const b = role === "B";
  return {
    options: (b && o.forB) || o.options,
    suggestion: (b && o.suggestionForB) || o.suggestion || null,
  };
}

// ---------- The couple's plan (both write it) ----------

const plans = () => getCollection<PlanDoc>("plans");

/** Creates the plan when planning starts (no-op if it exists): empty, or the AI's
 *  starting point when the couple chose "Use this as our plan" (screen 22). */
export async function startPlan(sessionId: ObjectId, text = "") {
  try {
    await (await plans()).updateOne(
      { sessionId },
      { $setOnInsert: { sessionId, text, rev: 0, updatedAt: new Date(), purgeAfter: purgeAfter() } },
      { upsert: true },
    );
  } catch (err) {
    if (!(err instanceof MongoServerError && err.code === 11000)) throw err; // created by the other partner
  }
}

export async function readPlan(sessionId: ObjectId) {
  return (await plans()).findOne({ sessionId });
}

/** Saves the plan if it is still at `rev`. Returns the new revision, or null on a conflict. */
export async function writePlan(sessionId: ObjectId, rev: number, text: string, by: Role, tidied = false): Promise<number | null> {
  const res = await (await plans()).updateOne(
    { sessionId, rev },
    { $set: { text, rev: rev + 1, updatedBy: by, tidied, updatedAt: new Date() } },
  );
  return res.modifiedCount ? rev + 1 : null;
}

// ---------- Plan-together mode (M10) ----------

const overlaps = () => getCollection<IdeaOverlapDoc>("ideaOverlaps");

/** Both partners' idea lists, for the plan_overlap step only (runs after both shared). */
export async function bothIdeas(sessionId: ObjectId, a: ObjectId, b: ObjectId) {
  const last = async (authorId: ObjectId) => (await myEntries(sessionId, authorId, "ideas")).at(-1)?.text ?? "";
  return { A: await last(a), B: await last(b) };
}

export async function putIdeaOverlap(sessionId: ObjectId, forA: OverlapOut, forB?: OverlapOut) {
  await (await overlaps()).replaceOne(
    { sessionId },
    { sessionId, overlap: forA, ...(forB && { forB }), createdAt: new Date(), purgeAfter: purgeAfter() },
    { upsert: true },
  );
}

/** Where the ideas meet, as `role` reads it (their own output language, DR8). */
export async function readIdeaOverlap(sessionId: ObjectId, role: Role): Promise<OverlapOut | null> {
  const o = await (await overlaps()).findOne({ sessionId });
  return o ? (role === "B" && o.forB) || o.overlap : null;
}

// ---------- Safety check input (M8) ----------

/** This author's texts not yet safety-checked (side, answers, corrections), oldest first,
 *  and the time of the newest one (the next check starts after it). */
export async function uncheckedTexts(sessionId: ObjectId, authorId: ObjectId, after?: Date) {
  const list = await (await entries())
    .find({ sessionId, authorId, kind: { $in: ["side", "ideas", "clarify_answer", "explain"] }, ...(after && { createdAt: { $gt: after } }) })
    .sort({ createdAt: 1 })
    .toArray();
  return {
    texts: list.flatMap((e) => ("text" in e && e.text ? [e.text] : [])),
    upTo: list.at(-1)?.createdAt ?? after ?? null,
  };
}

// ---------- Ending a session (M9, §8.3, §8.4) ----------

/** Deletes the session's content. With `keepShared` (both chose to save), everything both
 *  partners saw together stays, without purgeAfter: the shared view (both confirmed summaries),
 *  the options and suggestion, and the plan. Private entries and private summaries always go. */
export async function purgeSession(sessionId: ObjectId, keepShared = false) {
  await Promise.all([
    (await entries()).deleteMany({ sessionId }),
    (await summaries()).deleteMany({ sessionId }),
  ]);
  if (keepShared) {
    await (await shared()).updateMany({ sessionId }, { $unset: { purgeAfter: "" } });
    await (await overlaps()).updateMany({ sessionId }, { $unset: { purgeAfter: "" } });
    await (await optionSets()).updateMany({ sessionId }, { $unset: { purgeAfter: "" } });
    await (await plans()).updateMany({ sessionId }, { $unset: { purgeAfter: "" } });
  } else {
    await deleteSharedContent(sessionId);
  }
}

/** The shared view (or, in plan-together mode, where the ideas meet), the options and the plan. */
export async function deleteSharedContent(sessionId: ObjectId) {
  await (await shared()).deleteMany({ sessionId });
  await (await overlaps()).deleteMany({ sessionId });
  await (await optionSets()).deleteMany({ sessionId });
  await (await plans()).deleteMany({ sessionId });
}

/** "Delete for me": this author's own private content, now. */
export async function deleteMine(sessionId: ObjectId, authorId: ObjectId) {
  await (await entries()).deleteMany({ sessionId, authorId });
  await (await summaries()).deleteMany({ sessionId, authorId });
}

// ---------- Memory (T5, G12) ----------

const MEMORY_MAX = 1500;

/** A remembered session as background for the AI: its two confirmed summaries and the
 *  plan. Only shared content (both saw it, both chose to remember it); never private entries. */
export async function rememberedText(sessionId: ObjectId, names: { A: string; B: string }, when: Date): Promise<string | null> {
  const [v, o, plan] = await Promise.all([
    (await shared()).findOne({ sessionId }),
    (await overlaps()).findOne({ sessionId }),
    (await plans()).findOne({ sessionId }),
  ]);
  if (!v && !o) return null;
  const date = when.toISOString().slice(0, 10);
  const text = [
    `Session of ${date}.`,
    ...(v
      ? [`${names.A}'s confirmed summary: ${v.confirmedSummaries.A}`, `${names.B}'s confirmed summary: ${v.confirmedSummaries.B}`]
      : [`A plan they made together. Ideas they both had: ${o!.overlap.overlaps.join("; ") || "none"}.`]),
    plan?.text.trim() ? `Their plan: ${plan.text.trim()}` : "They didn't write a plan.",
  ].join("\n");
  return text.slice(0, MEMORY_MAX);
}
