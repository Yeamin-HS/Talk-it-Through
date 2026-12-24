// Options, suggestion and the couple's plan (spec §7.3, T2, T3, M7), against a live
// server with LLM_MOCK=true:   npm run dev   then   npm run test:options
// Uses temporary couples C988 (A/B) and C987 (another couple), removed afterwards.
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { ObjectId, type Db, type MongoClient } from "mongodb";
import { Device, connect, createCouples, removeCouples, waitFor } from "./helpers.ts";

const CODES = ["C988", "C987"];
let client: MongoClient;
let db: Db;
let A: Device, B: Device;
let id = "";

before(async () => {
  ({ client, db } = await connect());
  await createCouples(db, CODES);
  A = await new Device().login("c988-a");
  B = await new Device().login("c988-b");
});
after(async () => {
  await removeCouples(db, CODES);
  await client.close();
});

const view = async (d: Device) => (await d.req(`/api/session/${id}/state`)).json();
const act = (d: Device, body: object) => d.post(`/api/session/${id}/action`, body);
const actJson = async (d: Device, body: object) => (await act(d, body)).json();
const until = (d: Device, ok: (v: any) => boolean, what: string) => waitFor(() => view(d), ok, what);
const session = () => db.collection("sessions").findOne({ _id: new ObjectId(id) });
const calls = async (step: string) =>
  (await db.collection("events").find({ sessionId: new ObjectId(id), event: "llm_call", "meta.step": step }).toArray()).length;

/** A fresh session at shared_review; `fair` = both tapped This is fair. */
async function toShared(fair = true) {
  const couple = await db.collection("couples").findOne({ code: "C988" });
  await db.collection("sessions").deleteMany({ coupleId: couple!._id });
  id = (await (await A.post("/api/session/start", { topicType: "decision" })).json()).id;
  await A.post(`/api/session/${id}/heartbeat`);
  await B.post(`/api/session/${id}/join`);
  for (const d of [A, B]) await act(d, { type: "check_in", rating: 2 });
  for (const d of [A, B]) await act(d, { type: "submit_side", text: "my side" });
  await until(A, (v) => v.state === "clarifying", "clarifying");
  for (const d of [A, B]) await act(d, { type: "answer", index: 0, text: null });
  await act(A, { type: "more_questions", yes: false });
  await until(A, (v) => v.me.summary, "A summary");
  await until(B, (v) => v.me.summary, "B summary");
  for (const d of [A, B]) await act(d, { type: "accept" });
  await until(A, (v) => v.state === "shared_review" && v.shared, "shared view");
  if (fair) for (const d of [A, B]) await act(d, { type: "fair" });
}

beforeEach(() => toShared());

test("T2: options need both taps; a suggestion needs both taps too", async () => {
  let a = await actJson(A, { type: "want_options" });
  assert.deepEqual([a.state, a.me.wantsOptions, a.options], ["shared_review", true, null], "one tap is not enough");
  assert.equal((await view(B)).partner.wantsOptions, true);
  assert.equal((await act(A, { type: "want_options" })).status, 409, "once");
  assert.equal(await calls("options"), 0, "no AI call on one tap");

  await act(B, { type: "want_options" });
  a = await until(A, (v) => v.state === "options_shown" && v.options, "options");
  assert.ok(a.options.list.length >= 2 && a.options.list.length <= 3);
  for (const o of a.options.list) for (const k of ["title", "why", "asksOfA", "asksOfB"]) assert.ok(o[k], k);
  assert.equal(a.options.suggestion, null);

  a = await actJson(A, { type: "want_suggestion" });
  assert.deepEqual([a.state, a.me.wantsSuggestion], ["options_shown", true]);
  assert.equal(await calls("recommend"), 0, "no suggestion on one tap");
  await act(B, { type: "want_suggestion" });
  const b = await until(B, (v) => v.state === "recommendation_shown" && v.options?.suggestion, "suggestion");
  for (const k of ["suggestion", "reasoning", "caveats"]) assert.ok(b.options.suggestion[k], k);
  assert.deepEqual([await calls("options"), await calls("recommend")], [1, 1], "one call each");
});

test("gates: options only after both found it fair; nothing moves on before that", async () => {
  await toShared(false);
  assert.equal((await act(A, { type: "want_options" })).status, 409, "fair first");
  await act(A, { type: "fair" });
  assert.equal((await act(A, { type: "write_plan" })).status, 409, "partner hasn't found it fair yet");
  assert.equal((await act(A, { type: "take_it_from_here" })).status, 409);
  assert.equal((await act(A, { type: "want_suggestion" })).status, 409, "no options yet");
  assert.equal((await act(A, { type: "skip_plan" })).status, 409, "not planning");

  // Something's missing clears the "Show options" taps along with "fair".
  await act(A, { type: "want_options" });
  await act(B, { type: "missing" });
  const s = await session();
  assert.ok(s!.participants.every((p: any) => !p.wantsOptions && !p.fairAt));
});

test("T3: either partner can choose to write a plan or take it from here; the other sees who", async () => {
  let b = await actJson(B, { type: "write_plan" });
  assert.deepEqual([b.state, b.choice], ["planning", { byMe: true, kind: "plan" }]);
  assert.deepEqual(b.plan, { text: "", rev: 0, lastBy: null, tidied: false });
  const a = await view(A);
  assert.deepEqual([a.state, a.choice], ["planning", { byMe: false, kind: "plan" }]);

  await toShared();
  await act(A, { type: "want_options" });
  await act(B, { type: "want_options" });
  await until(A, (v) => v.options, "options");
  b = await actJson(B, { type: "take_it_from_here" });
  assert.deepEqual([b.state, b.choice], ["wrap_up", { byMe: true, kind: "done" }]);
  assert.ok((await session())!.wrapUpAt, "wrap-up clock started");
});

test("the plan: shared edits with revisions, both agree, any change clears agreement", async () => {
  await act(A, { type: "write_plan" });
  assert.equal((await act(A, { type: "plan_agree", rev: 0 })).status, 409, "nothing to agree to yet");

  let a = await actJson(A, { type: "plan_edit", text: "1. Eid day 1 with Ammu.", rev: 0 });
  assert.deepEqual([a.plan.rev, a.plan.lastBy], [1, "me"]);
  let b = await view(B);
  assert.deepEqual([b.plan.text, b.plan.lastBy], ["1. Eid day 1 with Ammu.", "partner"]);

  // B edits on top of an old revision → refused, nothing lost on the server.
  assert.equal((await act(B, { type: "plan_edit", text: "stale", rev: 0 })).status, 409);
  b = await actJson(B, { type: "plan_edit", text: "1. Eid day 1 with Ammu.\n2. Day 2 with Rafi's family.", rev: 1 });
  assert.equal(b.plan.rev, 2);

  // Agree to what you saw; an edit clears both agreements.
  assert.equal((await act(A, { type: "plan_agree", rev: 1 })).status, 409, "agreeing to an old version");
  a = await actJson(A, { type: "plan_agree", rev: 2 });
  assert.deepEqual([a.me.planAgreed, a.state], [true, "planning"]);
  assert.equal((await view(B)).partner.planAgreed, true);
  b = await actJson(B, { type: "plan_edit", text: "1. Eid day 1 with Ammu.\n2. Day 2 with Rafi's family.\n3. Decide next Eid by the 15th of Ramadan.", rev: 2 });
  assert.equal(b.partner.planAgreed, false, "A's agreement was cleared by B's change");

  // Tidy the wording (AI on request): saved as an edit; stale revision refused.
  assert.equal((await act(A, { type: "plan_tidy", rev: 2 })).status, 409);
  a = await actJson(A, { type: "plan_tidy", rev: 3 });
  assert.deepEqual([a.plan.rev, a.plan.tidied, a.plan.lastBy], [4, true, "me"]);
  assert.equal(await calls("plan_tidy"), 1);

  await act(A, { type: "plan_agree", rev: 4 });
  b = await actJson(B, { type: "plan_agree", rev: 4 });
  assert.equal(b.state, "wrap_up", "both agreed → wrap-up");
  assert.equal(b.plan.text, a.plan.text, "the plan is still readable at wrap-up");
  assert.deepEqual(b.choice, { byMe: false, kind: "plan" }, "the last choice was A's \"Write our own plan\"");
});

test("typing at the same time: edits to different parts merge; the same words clash (409)", async () => {
  await act(A, { type: "write_plan" });
  const v1 = "1. Ammu day 1.\n2. Rest day 2.";
  await act(A, { type: "plan_edit", text: v1, rev: 0 });
  // Both start from revision 1 and save at nearly the same moment.
  let a = await actJson(A, { type: "plan_edit", text: v1.replace("Ammu", "Ammu and Abbu"), rev: 1, base: v1 });
  assert.equal(a.plan.rev, 2);
  let b = await actJson(B, { type: "plan_edit", text: `${v1}\n3. Cousins day 3.`, rev: 1, base: v1 });
  assert.deepEqual([b.plan.text, b.plan.rev], ["1. Ammu and Abbu day 1.\n2. Rest day 2.\n3. Cousins day 3.", 3], "both edits kept");
  assert.equal((await view(A)).plan.text, b.plan.text, "A sees the merged plan");

  // Both change the same words: the second save is refused, nothing is overwritten.
  const v3 = b.plan.text;
  a = await actJson(A, { type: "plan_edit", text: v3.replace("Rest", "Sleep in"), rev: 3, base: v3 });
  assert.equal((await act(B, { type: "plan_edit", text: v3.replace("Rest", "Picnic"), rev: 3, base: v3 })).status, 409);
  assert.ok((await view(B)).plan.text.includes("Sleep in"));
  // A stale save without its base (an older client) is still refused, as before.
  assert.equal((await act(B, { type: "plan_edit", text: "stale", rev: 3 })).status, 409);
  assert.equal((await act(B, { type: "plan_edit", text: "x", rev: 0, base: "y".repeat(2001) })).status, 400);
});

test("skip the plan: either partner, from planning only", async () => {
  await act(A, { type: "write_plan" });
  const b = await actJson(B, { type: "skip_plan" });
  assert.deepEqual([b.state, b.choice.kind], ["wrap_up", "skip_plan"]);
  assert.equal((await session())!.planSkipped, true);
  assert.deepEqual((await view(A)).choice, { byMe: false, kind: "skip_plan" });
});

test("input is validated; another couple can't touch the plan", async () => {
  await act(A, { type: "write_plan" });
  assert.equal((await act(A, { type: "plan_edit", text: "x".repeat(2001), rev: 0 })).status, 400);
  assert.equal((await act(A, { type: "plan_edit", text: "x", rev: -1 })).status, 400);
  const other = await new Device().login("c987-a");
  assert.equal((await act(other, { type: "plan_edit", text: "not yours", rev: 0 })).status, 404);
  assert.equal((await act(other, { type: "plan_agree", rev: 0 })).status, 404);
  assert.equal((await act(A, { type: "plan_edit", text: "ok", rev: 0 })).status, 200);
  assert.equal((await view(B)).plan.text, "ok");
});
