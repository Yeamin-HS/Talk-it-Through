// Core loop (spec §7.3, M6) and the assistant break (§9.3, M5), against a live
// server with LLM_MOCK=true:   npm run dev   then   npm run test:core
// Uses temporary couple C992, removed afterwards.
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { ObjectId, type Db, type MongoClient } from "mongodb";
import { Device, connect, createCouples, removeCouples, waitFor, answerRound } from "./helpers.ts";

const CODES = ["C992"];
let client: MongoClient;
let db: Db;
let A: Device, B: Device;
let id = "";

before(async () => {
  ({ client, db } = await connect());
  await createCouples(db, CODES);
  A = await new Device().login("c992-a");
  B = await new Device().login("c992-b");
});
after(async () => {
  await db.collection("devFlags").deleteOne({ _id: "llm_fail" as never });
  await removeCouples(db, CODES);
  await client.close();
});

const view = async (d: Device) => (await d.req(`/api/session/${id}/state`)).json();
const act = (d: Device, body: object) => d.post(`/api/session/${id}/action`, body);
const actJson = async (d: Device, body: object) => (await act(d, body)).json();
const until = (d: Device, ok: (v: any) => boolean, what: string) => waitFor(() => view(d), ok, what);
const sessions = () => db.collection("sessions");
const llmCalls = () => db.collection("events").find({ sessionId: new ObjectId(id), event: "llm_call" }).toArray();

/** Fresh session, both checked in → telling. */
beforeEach(async () => {
  await db.collection("devFlags").deleteOne({ _id: "llm_fail" as never });
  const couple = await db.collection("couples").findOne({ code: "C992" });
  await sessions().deleteMany({ coupleId: couple!._id });
  id = (await (await A.post("/api/session/start", { topicType: "disagreement" })).json()).id;
  await A.post(`/api/session/${id}/heartbeat`);
  await B.post(`/api/session/${id}/join`);
  await act(A, { type: "check_in", rating: 2 });
  assert.equal((await actJson(B, { type: "check_in", rating: 2 })).state, "telling");
});

test("the whole core loop, with every gate (mock mode: zero AI calls)", async () => {
  const usageBefore = await db.collection("llmUsage").find().toArray();

  // DR1: one side in → no AI output, and the partner sees only "submitted".
  // Only its safety check (entry_check, §8.7) runs now; it shows nothing to anyone.
  let a = await actJson(A, { type: "submit_side", text: "Ami chai amra eksathe Eid plan kori." });
  assert.deepEqual([a.state, a.me.submitted], ["telling", true]);
  let b = await view(B);
  assert.deepEqual([b.partner.submitted, b.me.questions], [true, null]);
  assert.equal((await act(A, { type: "submit_side", text: "again" })).status, 409, "once only");
  await new Promise((r) => setTimeout(r, 1200));
  assert.deepEqual((await llmCalls()).map((c) => c.meta.step), ["entry_check"], "only the safety check until both have shared");

  // Both in → clarify for each → clarifying (3 questions each).
  await act(B, { type: "submit_side", text: "আমার মা এবার একা থাকবে।" });
  a = await until(A, (v) => v.state === "clarifying", "clarifying");
  assert.equal(a.me.questions.length, 3);
  assert.ok(a.me.questions[0].replies.length > 0, "quick replies");

  // Answer / skip, in order; B's skip completes the gate.
  assert.equal((await act(A, { type: "answer", index: 1, text: "x" })).status, 409, "questions in order");
  a = await (await answerRound(A, id, "The last minute. Ami age theke jante chai.")).json();
  assert.deepEqual([a.me.clarified, a.state], [true, "clarifying"]);
  b = await (await answerRound(B, id)).json(); // skip
  assert.equal(b.state, "clarifying", "more questions are offered first");
  assert.deepEqual((await llmCalls()).filter((c) => c.meta.step === "summarize_own"), [], "no summary before they decide");
  b = await actJson(B, { type: "more_questions", yes: false });
  assert.equal(b.state, "reviewing_own", "one 'no' moves both on");

  // Own summaries, each private.
  a = await until(A, (v) => v.me.summary, "A's summary");
  b = await until(B, (v) => v.me.summary, "B's summary");
  assert.ok(a.me.summary.feelings.length && a.me.summary.needs.length);
  assert.equal(a.shared, null);

  // Explain to the AI → rewrite → edited (marker only).
  a = await actJson(A, { type: "explain", text: "You made it sound like I dislike her family.", reasons: ["too_strong"] });
  assert.equal(a.me.rewriting, true);
  assert.equal((await act(A, { type: "accept" })).status, 409, "can't confirm while rewriting");
  a = await until(A, (v) => !v.me.rewriting && v.me.summary?.edited, "rewritten summary");

  // Edit myself.
  b = await actJson(B, { type: "edit", text: "I'm worried my mother will be alone this Eid, and I want that understood." });
  assert.equal(b.me.summary.edited, true);

  // DR2: confirm gate. A confirms, then changes their mind, then confirms again.
  a = await actJson(A, { type: "accept" });
  assert.deepEqual([a.me.confirmed, a.state], [true, "reviewing_own"]);
  assert.equal((await view(B)).partner.confirmed, true);
  a = await actJson(A, { type: "reopen" });
  assert.equal(a.me.confirmed, false);
  await act(A, { type: "accept" });
  assert.equal((await act(A, { type: "edit", text: "too late" })).status, 409, "no edits after confirming");

  // Both confirmed → shared view → shared_review.
  await act(B, { type: "accept" });
  a = await until(A, (v) => v.state === "shared_review" && v.shared, "shared view");
  b = await view(B);
  assert.equal(b.shared.B.text, "I'm worried my mother will be alone this Eid, and I want that understood.");
  assert.deepEqual([a.shared.A.edited, a.shared.B.edited], [true, true], "edited markers");
  assert.ok(a.shared.agree.length && a.shared.differ.length);

  // "Something's missing" sends only B back; the shared view is removed and rebuilt.
  b = await actJson(B, { type: "missing" });
  assert.deepEqual([b.state, b.me.confirmed, b.shared], ["reviewing_own", false, null]);
  a = await view(A);
  assert.deepEqual([a.state, a.me.confirmed, a.shared], ["reviewing_own", true, null]);
  assert.equal(await db.collection("sharedViews").countDocuments({ sessionId: new ObjectId(id) }), 0);
  await act(B, { type: "accept" });
  await until(A, (v) => v.state === "shared_review" && v.shared, "shared view again");

  // This is fair ×2.
  await act(A, { type: "fair" });
  b = await actJson(B, { type: "fair" });
  assert.deepEqual([b.me.fair, b.partner.fair, b.state], [true, true, "shared_review"]);
  assert.equal((await act(A, { type: "missing" })).status, 409, "after both found it fair");

  // Mock mode: no quota used, every call logged as mock, within the per-session budget.
  assert.deepEqual(await db.collection("llmUsage").find().toArray(), usageBefore, "llmUsage untouched");
  const calls = await llmCalls();
  assert.ok(calls.every((c) => c.meta.mock === true && c.meta.ok === true));
  const steps = calls.map((c) => c.meta.step).sort().join(",");
  // entry_check ×4: two sides, A's answers (B skipped: nothing to check), A's correction.
  // B's "Edit myself" gets the local keyword screen only.
  assert.equal(
    steps,
    "clarify,clarify,entry_check,entry_check,entry_check,entry_check,rewrite_own,shared_view,shared_view,summarize_own,summarize_own",
    "one call per job",
  );
  assert.ok(calls.length <= 11);
});

/** Both share, answer and get their summaries → reviewing_own. */
async function toReview() {
  await act(A, { type: "submit_side", text: "a" });
  await act(B, { type: "submit_side", text: "b" });
  await until(A, (v) => v.state === "clarifying", "clarifying");
  for (const d of [A, B]) await answerRound(d, id);
  await act(A, { type: "more_questions", yes: false });
  await until(A, (v) => v.me.summary, "summary");
}

test("more questions: 3, then 3 more and 4 more, each only if both ask; 10 at most, then the summaries", async () => {
  await act(A, { type: "submit_side", text: "a" });
  await act(B, { type: "submit_side", text: "b" });
  await until(A, (v) => v.state === "clarifying", "clarifying");
  assert.equal((await act(A, { type: "more_questions", yes: true })).status, 409, "my own questions first");
  await answerRound(A, id, "The last minute.");

  // One yes does nothing by itself; the partner sees only that it was tapped.
  let a = await actJson(A, { type: "more_questions", yes: true });
  assert.deepEqual([a.state, a.me.wantsMore, a.me.clarified], ["clarifying", true, true]);
  assert.equal((await act(A, { type: "more_questions", yes: true })).status, 409, "once per offer");
  await answerRound(B, id);
  let b = await view(B);
  assert.deepEqual([b.state, b.partner.wantsMore, b.me.wantsMore], ["clarifying", true, null]);
  await new Promise((r) => setTimeout(r, 1500));
  assert.ok(!(await llmCalls()).some((c) => ["clarify_more", "summarize_own"].includes(c.meta.step)), "no AI work on one yes");

  // Both yes → the first 3 stay, 3 more are added.
  await act(B, { type: "more_questions", yes: true });
  assert.equal((await act(A, { type: "more_questions", yes: false })).status, 409, "both said yes: decided");
  a = await until(A, (v) => v.me.questions?.length === 6, "A's second round");
  await until(B, (v) => v.me.questions?.length === 6, "B's second round");
  assert.deepEqual([a.me.answered, a.me.clarified, a.me.moreRounds, a.me.wantsMore], [3, false, 1, null]);

  // The second offer. A is a round ahead; B's own questions come first.
  a = await (await answerRound(A, id, "More", 3, 5)).json();
  assert.deepEqual([a.me.clarified, a.partner.clarified, a.state], [true, false, "clarifying"]);
  assert.equal((await act(A, { type: "answer", index: 6, text: "x" })).status, 409, "no question 7 yet");
  assert.equal((await actJson(A, { type: "more_questions", yes: true })).me.wantsMore, true);
  assert.equal((await act(B, { type: "more_questions", yes: true })).status, 409, "B's second round first");
  await answerRound(B, id, null, 3, 5);
  b = await view(B);
  assert.deepEqual([b.state, b.partner.wantsMore, b.me.wantsMore], ["clarifying", true, null], "offered again");
  await act(B, { type: "more_questions", yes: true });

  // The last 4, then no more offers.
  a = await until(A, (v) => v.me.questions?.length === 10, "A's last round");
  await until(B, (v) => v.me.questions?.length === 10, "B's last round");
  assert.equal(new Set(a.me.questions.map((q: any) => q.text)).size, 10, "every round is kept, none twice");
  a = await (await answerRound(A, id, "Last", 6, 9)).json();
  assert.deepEqual([a.me.clarified, a.me.moreRounds, a.state], [true, 2, "clarifying"]);
  assert.equal((await act(A, { type: "more_questions", yes: true })).status, 409, "no third offer");
  assert.equal((await act(A, { type: "answer", index: 10, text: "x" })).status, 400, "never past 10");
  b = await (await answerRound(B, id, null, 6, 9)).json();
  assert.equal(b.state, "reviewing_own", "straight to the summaries");
  await until(A, (v) => v.me.summary, "A's summary");
  await until(B, (v) => v.me.summary, "B's summary");
  const calls = await llmCalls();
  const n = (step: string) => calls.filter((c) => c.meta.step === step).length;
  assert.deepEqual([n("clarify"), n("clarify_more"), n("summarize_own")], [2, 4, 2], "one call per partner per round");
  assert.equal(n("entry_check"), 5, "two sides + A's three rounds (B skipped everything)");
});

test("more questions: a no at the second offer moves both on, but not before the partner is done", async () => {
  await act(A, { type: "submit_side", text: "a" });
  await act(B, { type: "submit_side", text: "b" });
  await until(A, (v) => v.state === "clarifying", "clarifying");
  for (const d of [A, B]) await answerRound(d, id);
  for (const d of [A, B]) await act(d, { type: "more_questions", yes: true });
  for (const d of [A, B]) await until(d, (v) => v.me.questions?.length === 6, "second round");
  await answerRound(A, id, null, 3, 5);
  const a = await actJson(A, { type: "more_questions", yes: false });
  assert.deepEqual([a.state, a.me.wantsMore], ["clarifying", false], "B is still answering");
  const b = await (await answerRound(B, id, null, 3, 5)).json();
  assert.equal(b.state, "reviewing_own", "one no is enough; B isn't asked again");
});

test("more questions: a yes can be taken back while the partner hasn't answered", async () => {
  await act(A, { type: "submit_side", text: "a" });
  await act(B, { type: "submit_side", text: "b" });
  await until(A, (v) => v.state === "clarifying", "clarifying");
  for (const d of [A, B]) await answerRound(d, id);
  await act(A, { type: "more_questions", yes: true });
  assert.equal((await actJson(A, { type: "more_questions", yes: false })).state, "reviewing_own");
  assert.equal((await act(B, { type: "more_questions", yes: true })).status, 409);
});

test("§8.2: a rewrite that repeats the private correction word for word is regenerated", async () => {
  await toReview();
  // The mock rewrite says "It's not that I don't like your family; …": 8 words in a row in common.
  await act(A, { type: "explain", text: "It's not that I don't like your family at all.", reasons: [] });
  await until(A, (v) => !v.me.rewriting, "rewrite");
  const steps = (await llmCalls()).map((c) => c.meta.step).filter((s) => s === "rewrite_own");
  assert.equal(steps.length, 2, "one regeneration");
});

test("input is validated", async () => {
  assert.equal((await act(A, { type: "submit_side", text: "   " })).status, 400);
  assert.equal((await act(A, { type: "submit_side", text: "x".repeat(4001) })).status, 400);
  assert.equal((await act(A, { type: "explain", text: "x", reasons: ["rude"] })).status, 400);
  assert.equal((await act(A, { type: "fair" })).status, 409, "fair outside shared_review");
});

test("put_into_words rewrites only my own draft and stores nothing", async () => {
  const res = await act(A, { type: "put_into_words", text: "ami chai amra eksathe thik kori" });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { rewritten: "Ami chai amra eksathe thik kori." });
  assert.equal(await db.collection("privateEntries").countDocuments({ sessionId: new ObjectId(id) }), 0);
  await act(A, { type: "submit_side", text: "done" });
  assert.equal((await act(A, { type: "put_into_words", text: "x" })).status, 409, "only before sharing");
});

test("§9.3: a 429 shows both partners the break, keeps the input, and recovers", async () => {
  // Every mock call fails with a 429: 2 models × (1 try + 3 retries).
  await db.collection("devFlags").replaceOne(
    { _id: "llm_fail" as never },
    { remaining: 8, status: 429, retryDelay: "0.01s" },
    { upsert: true },
  );
  await act(A, { type: "submit_side", text: "My side, saved before any AI call." });
  await act(B, { type: "submit_side", text: "Amar side." });

  const a = await until(A, (v) => v.assistant.status === "break", "break for A");
  const b = await view(B);
  assert.deepEqual([a.state, b.state, b.assistant.status], ["telling", "telling", "break"], "same state, both see it");
  assert.ok(new Date(a.assistant.nextAt).getTime() - Date.now() > 50_000, "next try in about 60 s");
  assert.equal(await db.collection("privateEntries").countDocuments({ sessionId: new ObjectId(id), kind: "side" }), 2, "input kept");
  assert.ok(await db.collection("events").findOne({ sessionId: new ObjectId(id), event: "llm_429" }));
  assert.ok(await db.collection("events").findOne({ sessionId: new ObjectId(id), event: "llm_fallback" }));

  // The quota is back; skip the 60 s wait.
  await sessions().updateOne({ _id: new ObjectId(id) }, { $set: { "ai.brk.nextAt": new Date() } });
  const back = await until(A, (v) => v.state === "clarifying", "recovered");
  assert.equal(back.assistant.status, "idle");
});

test("§9.3.4: still unreachable after 10 minutes → paused, and resumes where it was", async () => {
  await db.collection("devFlags").replaceOne({ _id: "llm_fail" as never }, { remaining: 8, retryDelay: "0.01s" }, { upsert: true });
  await act(A, { type: "submit_side", text: "a" });
  await act(B, { type: "submit_side", text: "b" });
  await until(A, (v) => v.assistant.status === "break", "break");

  await db.collection("devFlags").updateOne({ _id: "llm_fail" as never }, { $set: { remaining: 8 } });
  await sessions().updateOne(
    { _id: new ObjectId(id) },
    { $set: { "ai.brk.since": new Date(Date.now() - 11 * 60_000), "ai.brk.nextAt": new Date() } },
  );
  const p = await until(A, (v) => v.state === "paused", "paused");
  assert.deepEqual([p.pause.kind, p.pause.resumeTo], ["assistant", "telling"]);
  assert.ok(await db.collection("events").findOne({ sessionId: new ObjectId(id), event: "llm_unavailable" }));

  await db.collection("devFlags").deleteOne({ _id: "llm_fail" as never });
  await act(A, { type: "ready" });
  await act(B, { type: "ready" });
  await until(B, (v) => v.state === "clarifying", "resumed and recovered");
});
