// Session content (spec §7.4, §8). Server-only. This is the only module that
// reads or writes content collections:
//  - private (author-only): every read takes the author's id and filters on it (§8.1)
//  - shared: written only after both partners pass the gate
// Every document gets purgeAfter = now + 24 h (TTL safety net, §8.3).
import type { ObjectId } from "mongodb";
import { getCollection } from "@/lib/db";
import type { Role } from "@/lib/auth";
import type { InsightsOut, OwnSummaryOut } from "@/lib/llm/schemas";

const PURGE_MS = 24 * 60 * 60_000;
const purgeAfter = () => new Date(Date.now() + PURGE_MS);

export type Question = { text: string; replies: string[] };

/** kind: side | clarify_questions (the AI's questions, shown only to the side's author)
 *  | clarify_answer (null text = skipped) | explain ("Explain to the AI" correction). */
type EntryBody =
  | { kind: "side"; text: string; inputMode: "typed" | "voice" }
  | { kind: "clarify_questions"; questions: Question[] }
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

export async function myQuestions(sessionId: ObjectId, authorId: ObjectId): Promise<Question[]> {
  return (await myEntries(sessionId, authorId, "clarify_questions")).at(-1)?.questions ?? [];
}

/** Every private text this author wrote in the session (for the §8.2 overlap check). */
export async function myPrivateTexts(sessionId: ObjectId, authorId: ObjectId): Promise<string[]> {
  const list = await (await entries()).find({ sessionId, authorId, kind: { $in: ["side", "clarify_answer", "explain"] } }).toArray();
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
