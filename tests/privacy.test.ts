// Privacy (spec §8.1, §8.3, T1): one partner's private words never reach the
// other's device. Each partner's private content carries a unique marker; at
// every step the OTHER partner calls every endpoint and page it can reach, and
// no marker may appear. Live server, LLM_MOCK=true:  npm run test:privacy
// Uses temporary couples C991 (A/B) and C990 (another couple).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { ObjectId, type Db, type MongoClient } from "mongodb";
import { Device, connect, createCouples, removeCouples, waitFor, answerRound } from "./helpers.ts";

const CODES = ["C991", "C990"];
const tag = (what: string) => `${what}${Math.random().toString(36).slice(2, 8)}`;
// Words that only ever appear in one partner's private content.
const PRIV = {
  A: { side: tag("asidezq"), question: tag("aquestionzq"), answer: tag("aanswerzq"), draft: tag("adraftzq"), explain: tag("aexplainzq") },
  B: { side: tag("bsidezq"), question: tag("bquestionzq"), answer: tag("banswerzq"), draft: tag("bdraftzq"), explain: tag("bexplainzq") },
};
// A's About-me note (T4): never quoted, never shown to the partner.
const ABOUT_A = tag("aaboutmezq");
// A's edited summary: private until both confirm, then shared on purpose.
const A_CONFIRMED = tag("aconfirmedzq");

let client: MongoClient;
let db: Db;
let A: Device, B: Device, other: Device;
let id = "";
const sid = () => new ObjectId(id);

before(async () => {
  ({ client, db } = await connect());
  await createCouples(db, CODES);
  A = await new Device().login("c991-a");
  B = await new Device().login("c991-b");
  other = await new Device().login("c990-a");
  await A.req("/api/settings", { method: "PATCH", body: JSON.stringify({ aboutMe: `I get quiet when upset ${ABOUT_A}.` }) });
});
after(async () => {
  await removeCouples(db, CODES);
  await client.close();
});

const view = async (d: Device) => (await d.req(`/api/session/${id}/state`)).json();
const act = (d: Device, body: object) => d.post(`/api/session/${id}/action`, body);

/** Everything `d` can read: every API route and page, plus refused actions. */
async function everything(d: Device): Promise<string> {
  const reads = [
    d.req(`/api/session/${id}/state`),
    d.req(`/api/session/${id}/state?since=0`),
    d.req("/api/auth/me"),
    d.post("/api/presence"),
    d.post(`/api/session/${id}/heartbeat`),
    d.post(`/api/session/${id}/join`),
    d.post("/api/session/start", { topicType: "plan" }),
    d.req(`/session/${id}`),
    d.req("/home"),
    d.req("/settings"),
    // refused actions (never allowed in these states), and an invalid one
    act(d, { type: "ready" }),
    act(d, { type: "cancel" }),
    act(d, { type: "nope" }),
  ];
  const texts = await Promise.all((await Promise.all(reads)).map((r) => r.text()));
  return texts.join("\n");
}

async function assertNoLeak(reader: Device, owner: "A" | "B", step: string, extra: string[] = []) {
  const seen = (await everything(reader)).toLowerCase();
  for (const [kind, marker] of Object.entries(PRIV[owner])) {
    assert.ok(!seen.includes(marker), `${step}: ${owner}'s private ${kind} reached ${owner === "A" ? "B" : "A"}`);
  }
  for (const m of extra) assert.ok(!seen.includes(m), `${step}: ${m} leaked`);
}
async function bothWays(step: string, extraForB: string[] = []) {
  await assertNoLeak(B, "A", step, [ABOUT_A, ...extraForB]);
  await assertNoLeak(A, "B", step);
}

/** Puts a marker into `who`'s own private AI output (questions / summary), as if the AI had echoed them. */
async function plant(who: "A" | "B", field: "question" | "draft") {
  const user = await db.collection("users").findOne({ username: `c991-${who.toLowerCase()}` });
  if (field === "question") {
    await db.collection("privateEntries").updateMany(
      { sessionId: sid(), authorId: user!._id, kind: "clarify_questions" },
      { $set: { "questions.0.text": `Did you mean ${PRIV[who].question}?` } },
    );
  } else {
    await db.collection("privateSummaries").updateOne(
      { sessionId: sid(), authorId: user!._id },
      { $set: { summary: `I feel ${PRIV[who].draft}.`, keyFeelings: [PRIV[who].draft] } },
    );
  }
  // bump the version so views are rebuilt
  await db.collection("sessions").updateOne({ _id: sid() }, { $inc: { version: 1 } });
}

test("no private words reach the partner at any step (§8.1)", async () => {
  id = (await (await A.post("/api/session/start", { topicType: "disagreement", note: "Can we talk?" })).json()).id;
  await A.post(`/api/session/${id}/heartbeat`);
  await B.post(`/api/session/${id}/join`);
  await act(A, { type: "check_in", rating: 5 });
  await act(B, { type: "check_in", rating: 1 });
  assert.equal((await view(A)).state, "telling");
  const bView = JSON.stringify(await view(B));
  assert.ok(!bView.includes('"rating"') && !bView.includes('"checkIn":5'), "check-in rating stays private");

  // telling: A's side is in, B's not yet.
  await act(A, { type: "submit_side", text: `Ami chai ${PRIV.A.side} amra eksathe plan kori.` });
  await bothWays("telling (A shared)");
  await act(B, { type: "submit_side", text: `I worry ${PRIV.B.side} about my mother.` });

  // clarifying: each one's questions are theirs only.
  await waitFor(() => view(A), (v) => v.state === "clarifying", "clarifying");
  await plant("A", "question");
  await plant("B", "question");
  assert.ok(JSON.stringify(await view(A)).includes(PRIV.A.question), "A sees their own question");
  await bothWays("clarifying");
  await answerRound(A, id, `Mostly ${PRIV.A.answer}.`);
  await bothWays("clarifying (A answered)");
  await answerRound(B, id, `Both, ${PRIV.B.answer}.`);

  // Both ask for more: the follow-up questions and answers are just as private.
  for (const [offer, total] of [[1, 6], [2, 10]]) {
    for (const d of [A, B]) await act(d, { type: "more_questions", yes: true });
    for (const d of [A, B]) await waitFor(() => view(d), (v) => v.me.questions?.length === total, "follow-up questions");
    await plant("A", "question");
    await plant("B", "question");
    await bothWays(`clarifying (follow-ups ${offer})`);
    for (const [d, who] of [[A, "A"], [B, "B"]] as const) await answerRound(d, id, `More ${PRIV[who].answer}.`, offer * 3, total - 1);
  }

  // reviewing_own: drafts, corrections and edits are private.
  await waitFor(() => view(A), (v) => v.me.summary && v.state === "reviewing_own", "A summary");
  await waitFor(() => view(B), (v) => v.me.summary, "B summary");
  await plant("A", "draft");
  await plant("B", "draft");
  assert.ok(JSON.stringify(await view(A)).includes(PRIV.A.draft), "A sees their own draft");
  await bothWays("reviewing_own (drafts)");

  await act(A, { type: "explain", text: `You missed ${PRIV.A.explain}.`, reasons: ["missed_something"] });
  await act(B, { type: "explain", text: `Not quite: ${PRIV.B.explain}.`, reasons: [] });
  await waitFor(() => view(A), (v) => !v.me.rewriting, "A rewrite");
  await waitFor(() => view(B), (v) => !v.me.rewriting, "B rewrite");
  await bothWays("reviewing_own (explained)");

  await act(A, { type: "edit", text: `I want us to decide together, ${A_CONFIRMED}.` });
  await act(A, { type: "accept" });
  await bothWays("reviewing_own (A confirmed, B not yet)", [A_CONFIRMED]);

  // shared_review: only the confirmed summaries and insights are shared.
  await act(B, { type: "accept" });
  const shared = await waitFor(() => view(B), (v) => v.state === "shared_review" && v.shared, "shared view");
  assert.ok(shared.shared.A.text.includes(A_CONFIRMED), "A's confirmed summary is now shared, as intended");
  assert.equal(shared.shared.A.edited, true, "with a content-free edited marker (T1)");
  await bothWays("shared_review");
  assert.ok(!("summary" in shared.partner) && !("questions" in shared.partner), "partner has status fields only");

  // Options, suggestion and the plan are shared on purpose; private words still stay private.
  for (const d of [A, B]) await act(d, { type: "fair" });
  for (const d of [A, B]) await act(d, { type: "want_options" });
  await waitFor(() => view(A), (v) => v.state === "options_shown" && v.options, "options");
  for (const d of [A, B]) await act(d, { type: "want_suggestion" });
  await waitFor(() => view(A), (v) => v.options?.suggestion, "suggestion");
  await bothWays("options and suggestion");
  await act(B, { type: "write_plan" });
  await act(A, { type: "plan_edit", text: "1. Decide by the 15th.", rev: 0 });
  await bothWays("planning");
  await act(A, { type: "plan_agree", rev: 1 });
  await act(B, { type: "plan_agree", rev: 1 });
  assert.equal((await view(A)).state, "wrap_up");
  await act(B, { type: "save_choice", choice: "save" });
  await bothWays("wrap_up");

  // Another couple sees nothing at all.
  assert.equal((await other.req(`/api/session/${id}/state`)).status, 404);
  assert.equal((await other.req(`/session/${id}`)).status, 404);
});

test("content documents are purgeable and logs hold no content (§8.3, §9.2)", async () => {
  for (const c of ["privateEntries", "privateSummaries", "sharedViews", "optionSets", "plans"]) {
    const docs = await db.collection(c).find({ sessionId: sid() }).toArray();
    assert.ok(docs.length > 0, c);
    for (const d of docs) {
      const hours = (d.purgeAfter.getTime() - Date.now()) / 3_600_000;
      assert.ok(hours > 23 && hours <= 24, `${c}.purgeAfter ≈ now + 24 h`);
    }
  }
  const events = JSON.stringify(await db.collection("events").find({ sessionId: sid() }).toArray());
  for (const who of ["A", "B"] as const) for (const m of Object.values(PRIV[who])) assert.ok(!events.includes(m), "events");
  const session = JSON.stringify(await db.collection("sessions").findOne({ _id: sid() }));
  for (const m of [...Object.values(PRIV.A), ...Object.values(PRIV.B)]) assert.ok(!session.includes(m), "session doc has no content");
});

test("a saved session keeps only what both saw; private words are gone (§8.3, DR6)", async () => {
  await act(A, { type: "save_choice", choice: "save" });
  for (const d of [A, B]) await act(d, { type: "finish" });
  const b = await waitFor(() => view(B), (v) => v.state === "closed", "closed");
  assert.ok(b.saved && b.shared.A.text.includes(A_CONFIRMED), "the confirmed (shared) summary is what's kept");
  for (const c of ["privateEntries", "privateSummaries"]) {
    assert.equal(await db.collection(c).countDocuments({ sessionId: sid() }), 0, `${c} deleted`);
  }
  const comment = tag("asurveyzq");
  await act(A, { type: "survey", answers: [5, 4, 3, 2, 1], comment });
  await bothWays("closed and saved", [comment, '"accurate"']);
  assert.ok(b.options.list.length, "the options both asked for are kept too");
  const kept = JSON.stringify([
    ...(await db.collection("sharedViews").find({ sessionId: sid() }).toArray()),
    ...(await db.collection("optionSets").find({ sessionId: sid() }).toArray()),
  ]);
  for (const m of [...Object.values(PRIV.A), ...Object.values(PRIV.B)]) assert.ok(!kept.includes(m), "no private words kept");
});
