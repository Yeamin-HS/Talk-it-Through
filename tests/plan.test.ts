// Plan-together mode (spec §7.3, screen 22, DR7, M10), against a live server with
// LLM_MOCK=true:   npm run dev   then   npm run test:plan
// Uses temporary couples C980 (A/B) and C979 (another couple), removed afterwards.
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { ObjectId, type Db, type MongoClient } from "mongodb";
import { Device, connect, createCouples, removeCouples, waitFor } from "./helpers.ts";

const CODES = ["C980", "C979"];
const IDEAS_A = `Visit Amma on day 1\nCousins get-together zqideaa${Math.random().toString(36).slice(2, 7)}`;
const IDEAS_B = `Visit Amma on day 1\nA rest day at home zqideab${Math.random().toString(36).slice(2, 7)}`;
let client: MongoClient;
let db: Db;
let A: Device, B: Device;
let id = "";

before(async () => {
  ({ client, db } = await connect());
  await createCouples(db, CODES);
  A = await new Device().login("c980-a");
  B = await new Device().login("c980-b");
});
after(async () => {
  await removeCouples(db, CODES);
  await client.close();
});

const view = async (d: Device) => (await d.req(`/api/session/${id}/state`)).json();
const act = (d: Device, body: object) => d.post(`/api/session/${id}/action`, body);
const actJson = async (d: Device, body: object) => (await act(d, body)).json();
const until = (d: Device, ok: (v: any) => boolean, what: string) => waitFor(() => view(d), ok, what);
const sid = () => new ObjectId(id);
const steps = async () =>
  (await db.collection("events").find({ sessionId: sid(), event: "llm_call", "meta.ok": true }).toArray()).map((c) => c.meta.step).sort();

/** A fresh session on `topic`, both checked in → telling. */
async function toTelling(topic = "plan") {
  const couple = await db.collection("couples").findOne({ code: "C980" });
  await db.collection("sessions").deleteMany({ coupleId: couple!._id, open: true });
  id = (await (await A.post("/api/session/start", { topicType: topic, note: "Eid weekend?" })).json()).id;
  await A.post(`/api/session/${id}/heartbeat`);
  await B.post(`/api/session/${id}/join`);
  for (const d of [A, B]) await act(d, { type: "check_in", rating: 2 });
}
async function toIdeas() {
  await toTelling();
  await act(A, { type: "submit_side", text: IDEAS_A });
  await act(B, { type: "submit_side", text: IDEAS_B });
  return until(A, (v) => v.state === "shared_review" && v.ideas, "where the ideas meet");
}

beforeEach(() => toTelling());

test("ideas are listed privately, then both see where they meet (screen 22), with no summary steps", async () => {
  let a = await actJson(A, { type: "submit_side", text: IDEAS_A });
  assert.deepEqual([a.state, a.step, a.me.submitted], ["telling", 2, true]);
  let b = await view(B);
  assert.equal(b.partner.submitted, true);
  await act(B, { type: "submit_side", text: IDEAS_B });

  a = await until(A, (v) => v.state === "shared_review" && v.ideas, "where the ideas meet");
  b = await view(B);
  assert.equal(a.step, 3, "step 3 of 4");
  assert.deepEqual(a.ideas.overlaps, ["Visit Amma on day 1", "A quiet dinner, just the two of you"]);
  assert.deepEqual(a.ideas.differences.map((d: any) => d.label), ["C980A", "C980B"], "who listed it, by name");
  assert.ok(a.ideas.suggestedPlan && a.ideas.title === "Eid weekend");
  assert.deepEqual(b.ideas, a.ideas, "the same for both (same settings)");
  assert.equal(a.shared, null);

  // One call for where they meet, plus each list's safety check. No clarify, no summaries.
  assert.deepEqual(await steps(), ["entry_check", "entry_check", "plan_overlap"]);
  const kinds = (await db.collection("privateEntries").find({ sessionId: sid() }).toArray()).map((e) => e.kind);
  assert.deepEqual(kinds, ["ideas", "ideas"]);

  // Each list stays with its writer: the raw lists never reach the other partner.
  const markerA = IDEAS_A.split("zqideaa")[1];
  const markerB = IDEAS_B.split("zqideab")[1];
  const seenByB = [JSON.stringify(b), await (await B.req(`/session/${id}`)).text(), await (await B.req("/home")).text()].join("");
  const seenByA = [JSON.stringify(a), await (await A.req(`/session/${id}`)).text()].join("");
  assert.ok(!seenByB.includes(markerA), "A's list never reaches B");
  assert.ok(!seenByA.includes(markerB), "B's list never reaches A");
});

test("either partner can start from the suggested plan (T3); the other sees who; then the usual plan and wrap-up", async () => {
  const a0 = await toIdeas();
  const b = await actJson(B, { type: "use_suggested_plan" });
  assert.deepEqual([b.state, b.step, b.choice], ["planning", 4, { byMe: true, kind: "suggested" }]);
  assert.equal(b.plan.text, a0.ideas.suggestedPlan, "the plan starts from the suggestion");
  let a = await view(A);
  assert.deepEqual(a.choice, { byMe: false, kind: "suggested" });

  a = await actJson(A, { type: "plan_edit", text: `${a.plan.text}\nDay 3: rest.`, rev: 0 });
  await act(A, { type: "plan_agree", rev: 1 });
  assert.equal((await actJson(B, { type: "plan_agree", rev: 1 })).state, "wrap_up");

  // A joint save keeps where the ideas met and the plan; the lists themselves are deleted.
  for (const d of [A, B]) await act(d, { type: "save_choice", choice: "save" });
  for (const d of [A, B]) await act(d, { type: "finish" });
  a = await until(A, (v) => v.state === "closed", "closed");
  assert.ok(a.saved && a.ideas && a.plan.text.includes("Day 3"));
  assert.equal(await db.collection("privateEntries").countDocuments({ sessionId: sid() }), 0);
  const kept = await db.collection("ideaOverlaps").findOne({ sessionId: sid() });
  assert.ok(kept && kept.purgeAfter === undefined, "kept without TTL");
});

test("Write our own instead: an empty plan; nothing kept without a joint save", async () => {
  await toIdeas();
  const a = await actJson(A, { type: "write_plan" });
  assert.deepEqual([a.state, a.plan.text, a.choice.kind], ["planning", "", "plan"]);
  assert.equal((await act(B, { type: "use_suggested_plan" })).status, 409, "already planning");
  assert.ok((await db.collection("ideaOverlaps").findOne({ sessionId: sid() }))!.purgeAfter, "purgeAfter set (TTL)");
  await act(B, { type: "skip_plan" });
  for (const d of [A, B]) await act(d, { type: "finish" });
  await until(A, (v) => v.state === "closed", "closed");
  assert.equal(await db.collection("ideaOverlaps").countDocuments({ sessionId: sid() }), 0);
});

test("options in plan mode: both taps, a suggestion, then the starting point; all kept by a joint save", async () => {
  const a0 = await toIdeas();
  let a = await actJson(A, { type: "want_options" });
  assert.deepEqual([a.state, a.me.wantsOptions, a.options], ["shared_review", true, null], "one tap is not enough");
  await act(B, { type: "want_options" });
  a = await until(A, (v) => v.state === "options_shown" && v.options, "options");
  assert.deepEqual([a.step, a.options.list.length], [4, 3]);
  for (const d of [A, B]) await act(d, { type: "want_suggestion" });
  await until(A, (v) => v.options?.suggestion, "suggestion");
  a = await actJson(A, { type: "use_suggested_plan" });
  assert.deepEqual([a.state, a.plan.text], ["planning", a0.ideas.suggestedPlan]);
  for (const d of [A, B]) await act(d, { type: "plan_agree", rev: 0 });
  for (const d of [A, B]) await act(d, { type: "save_choice", choice: "save" });
  for (const d of [A, B]) await act(d, { type: "finish" });
  a = await until(A, (v) => v.state === "closed", "closed");
  assert.ok(a.saved && a.ideas && a.options.list.length === 3 && a.options.suggestion && a.plan.text);
});

test("options can still be asked for after one partner started the plan; the plan is kept", async () => {
  await toIdeas();
  await act(A, { type: "write_plan" });
  await act(A, { type: "plan_edit", text: "1. Our own idea.", rev: 0 });
  await act(A, { type: "want_options" });
  await act(B, { type: "want_options" });
  await until(B, (v) => v.state === "options_shown" && v.options, "options");
  const b = await actJson(B, { type: "write_plan" });
  assert.deepEqual([b.state, b.plan.text, b.optionsReady], ["planning", "1. Our own idea.", true]);
  assert.equal((await act(B, { type: "want_options" })).status, 409, "once");
  assert.equal((await view(A)).state, "planning", "stays in planning");
});

test("gates: the suggested plan only in plan mode", async () => {
  await toTelling("disagreement");
  for (const d of [A, B]) await act(d, { type: "submit_side", text: "my side" });
  const a = await until(A, (v) => v.state === "clarifying", "clarifying (not plan mode)");
  assert.equal(a.step, 3);
  assert.equal((await act(A, { type: "use_suggested_plan" })).status, 409);
});

test("a safety cue in an idea list stops the session, like a side (§8.7)", async () => {
  await act(A, { type: "submit_side", text: "Visit Amma\nHe hits me when he is angry" });
  const a = await until(A, (v) => v.state === "stopped", "stopped");
  assert.equal(a.showHelp, true);
  assert.equal((await view(B)).showHelp, false);
});

test("another couple gets 404", async () => {
  await toIdeas();
  const other = await new Device().login("c979-a");
  assert.equal((await act(other, { type: "use_suggested_plan" })).status, 404);
  assert.equal((await other.req(`/api/session/${id}/state`)).status, 404);
});
