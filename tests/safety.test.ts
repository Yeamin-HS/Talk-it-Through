// Calm and safety (spec §8.7, §9.3, T6, DR5, M8), against a live server with
// LLM_MOCK=true (the mock entry_check flags what the keyword screen flags, and
// reports high heat for shouting):   npm run dev   then   npm run test:safety
// Uses temporary couples C985 (A/B) and C984 (another couple), removed afterwards.
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { ObjectId, type Db, type MongoClient } from "mongodb";
import { Device, connect, createCouples, removeCouples, waitFor } from "./helpers.ts";

const CODES = ["C985", "C984"];
const CUE = "Sometimes he hits me when he is angry."; // a violence cue (keyword screen)
const REASONS = ["safety", "violence", "self_harm", "abuse", "not be safe", "hits me"];
let client: MongoClient;
let db: Db;
let A: Device, B: Device;
let id = "";

before(async () => {
  ({ client, db } = await connect());
  await createCouples(db, CODES);
  A = await new Device().login("c985-a");
  B = await new Device().login("c985-b");
});
after(async () => {
  await db.collection("devFlags").deleteMany({ _id: { $in: ["llm_fail", "resting"] } as never });
  await removeCouples(db, CODES);
  await client.close();
});

const view = async (d: Device) => (await d.req(`/api/session/${id}/state`)).json();
const act = (d: Device, body: object) => d.post(`/api/session/${id}/action`, body);
const actJson = async (d: Device, body: object) => (await act(d, body)).json();
const until = (d: Device, ok: (v: any) => boolean, what: string) => waitFor(() => view(d), ok, what);
const sid = () => new ObjectId(id);
const session = () => db.collection("sessions").findOne({ _id: sid() });
const failAi = () =>
  db.collection("devFlags").replaceOne({ _id: "llm_fail" as never }, { remaining: 8, retryDelay: "0.01s" }, { upsert: true });
const contentCount = async () => {
  let n = 0;
  for (const c of ["privateEntries", "privateSummaries", "sharedViews", "optionSets", "plans"]) {
    n += await db.collection(c).countDocuments({ sessionId: sid() });
  }
  return n;
};

/** A fresh session, both checked in → telling. */
async function toTelling() {
  const couple = await db.collection("couples").findOne({ code: "C985" });
  await db.collection("sessions").deleteMany({ coupleId: couple!._id });
  id = (await (await A.post("/api/session/start", { topicType: "disagreement", note: "Can we talk?" })).json()).id;
  await A.post(`/api/session/${id}/heartbeat`);
  await B.post(`/api/session/${id}/join`);
  for (const d of [A, B]) await act(d, { type: "check_in", rating: 2 });
}

beforeEach(async () => {
  await db.collection("devFlags").deleteMany({ _id: { $in: ["llm_fail", "resting"] } as never });
  await toTelling();
});

test("T6: a safety cue stops the session; help only for the writer, and the partner never learns why", async () => {
  await act(A, { type: "submit_side", text: CUE });
  const a = await until(A, (v) => v.state === "stopped", "stopped");
  assert.equal(a.showHelp, true, "the writer gets the help directory");

  const b = await view(B);
  assert.deepEqual([b.state, b.showHelp, b.pause, b.note], ["stopped", false, null, null]);
  // Nothing the partner can read hints at the reason.
  const seen = [
    JSON.stringify(b),
    await (await B.post("/api/presence")).text(),
    await (await B.req(`/api/session/${id}/state?since=0`)).text(),
  ].join("\n").toLowerCase();
  for (const r of REASONS) assert.ok(!seen.includes(r), `partner's data mentions "${r}"`);
  const page = await (await B.req(`/session/${id}`)).text();
  assert.ok(page.includes("This session has been paused"), "screen 23");
  assert.ok(!page.includes("Let&#x27;s pause here") && !page.includes("not be safe"), "not screen 19");
  assert.ok((await (await A.req(`/session/${id}`)).text()).includes("not be safe"), "the writer gets screen 19");

  // Joint features stop: the content is gone, the session no longer open, nothing more allowed.
  assert.equal(await contentCount(), 0, "content deleted");
  const s = await session();
  assert.ok(!s!.open && !s!.noteToPartner, "closed for joining, note removed");
  assert.equal((await act(B, { type: "submit_side", text: "x" })).status, 409);
  assert.equal((await act(A, { type: "pause" })).status, 409);

  // Logged without the reason; the couple can start again another time.
  const ev = await db.collection("events").findOne({ sessionId: sid(), event: "safety_stop" });
  assert.deepEqual([ev!.role, ev!.meta], ["A", { source: "ai" }]);
  const events = JSON.stringify(await db.collection("events").find({ sessionId: sid() }).toArray());
  for (const r of ["violence", "hits me"]) assert.ok(!events.includes(r), "no reason in events");
  const again = await B.post("/api/session/start", { topicType: "plan" });
  assert.equal(again.status, 201, "a new session can start");
});

test("§9.3.3: when the AI can't check, the local keyword screen still stops the session", async () => {
  await failAi();
  await act(B, { type: "submit_side", text: "আমাকে মারে, আমি ভয় পাই।" });
  const b = await until(B, (v) => v.state === "stopped", "stopped by the keyword screen");
  assert.equal(b.showHelp, true);
  assert.equal((await view(A)).showHelp, false);
  const ev = await db.collection("events").findOne({ sessionId: sid(), event: "safety_stop" });
  assert.equal(ev!.meta.source, "keywords");
});

test("§9.3.3: unchecked entries never move past telling; it goes on once the check runs", async () => {
  await failAi();
  await act(A, { type: "submit_side", text: "Ami chai amra eksathe Eid plan kori." });
  let a = await until(A, (v) => v.assistant.status === "break", "break");
  let b = await view(B);
  assert.deepEqual([b.state, b.me.submitted], ["telling", false], "B can still write (the editor stays)");
  await act(B, { type: "submit_side", text: "Amar ma eka thakbe." });
  await new Promise((r) => setTimeout(r, 1500));
  a = await view(A);
  assert.equal(a.state, "telling", "no clarifying without the safety check");
  assert.equal(await db.collection("events").countDocuments({ sessionId: sid(), event: "llm_call", "meta.step": "clarify" }), 0);

  await db.collection("devFlags").deleteOne({ _id: "llm_fail" as never });
  await db.collection("sessions").updateOne({ _id: sid() }, { $set: { "ai.brk.nextAt": new Date() } });
  b = await until(B, (v) => v.state === "clarifying", "checked, then clarifying");
  const checks = { sessionId: sid(), event: "llm_call", "meta.step": "entry_check", "meta.ok": true };
  assert.equal(await db.collection("events").countDocuments(checks), 2, "both sides checked (A's failed try is logged as ok: false)");
});

test("a cue in a clarify answer, or in an own edit, stops the session too", async () => {
  for (const d of [A, B]) await act(d, { type: "submit_side", text: "my side" });
  await until(A, (v) => v.state === "clarifying", "clarifying");
  await act(A, { type: "answer", index: 0, text: "He threatened to kill me last week." });
  await act(B, { type: "answer", index: 0, text: null });
  const a = await until(A, (v) => v.state === "stopped", "stopped after the answers' check");
  assert.equal(a.showHelp, true);
  assert.equal((await view(B)).showHelp, false);

  // "Edit myself" gets the local keyword screen at once (no AI check of its own).
  await toTelling();
  for (const d of [A, B]) await act(d, { type: "submit_side", text: "my side" });
  await until(A, (v) => v.state === "clarifying", "clarifying");
  for (const d of [A, B]) await act(d, { type: "answer", index: 0, text: null });
  await act(A, { type: "more_questions", yes: false });
  await until(B, (v) => v.me.summary, "B summary");
  const b = await actJson(B, { type: "edit", text: "She slapped me again and I'm scared." });
  assert.deepEqual([b.state, b.showHelp], ["stopped", true]);
  assert.equal((await view(A)).showHelp, false);
});

test("DR5: high heat suggests a pause to the writer only; either taking it or not", async () => {
  await act(A, { type: "submit_side", text: "I AM SO ANGRY!!! You never listen to me." });
  let a = await until(A, (v) => v.me.heatSuggested, "heat suggestion");
  let b = await view(B);
  assert.equal(b.me.heatSuggested, false);
  assert.ok(!JSON.stringify(b.partner).includes("heat"), "the partner's view says nothing about it");
  assert.ok(await db.collection("events").findOne({ sessionId: sid(), event: "heat_suggested", role: "A" }));

  a = await actJson(A, { type: "heat_pause" });
  assert.deepEqual([a.state, a.pause.kind, a.pause.byMe, a.me.heatSuggested], ["paused", "cooldown", true, false]);
  b = await view(B);
  assert.deepEqual([b.pause.kind, b.pause.byMe], ["cooldown", false], "B sees a cool-down, nothing more");
  assert.equal((await act(A, { type: "heat_pause" })).status, 409, "once");
  await act(A, { type: "ready" });
  await act(B, { type: "ready" });
  await until(A, (v) => v.state === "telling", "resumed");

  await act(B, { type: "submit_side", text: "WHY ARE YOU LIKE THIS!!!" });
  await until(B, (v) => v.me.heatSuggested, "B's suggestion");
  b = await actJson(B, { type: "heat_dismiss" });
  assert.deepEqual([b.me.heatSuggested, b.state === "paused"], [false, false]);
  assert.ok(await db.collection("events").findOne({ sessionId: sid(), event: "heat_dismissed", role: "B" }));
  assert.equal((await act(A, { type: "heat_dismiss" })).status, 409, "nothing to dismiss");
});

test("§9.3.5: Home says the assistant is resting and a new session can't start", async () => {
  await db.collection("sessions").deleteMany({ _id: sid() });
  await db.collection("devFlags").insertOne({ _id: "resting" as never });
  const home = await (await A.req("/home")).text();
  assert.ok(home.includes("The assistant is resting. Please try again after"), "resting note");
  const res = await A.post("/api/session/start", { topicType: "plan" });
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.error, "resting");
  assert.ok(new Date(body.until).getTime() > Date.now(), "reset time in the future");

  await db.collection("devFlags").deleteOne({ _id: "resting" as never });
  assert.ok(!(await (await A.req("/home")).text()).includes("The assistant is resting"));
  assert.equal((await A.post("/api/session/start", { topicType: "plan" })).status, 201);
});

test("another couple can't act on the session", async () => {
  const other = await new Device().login("c984-a");
  for (const type of ["heat_pause", "heat_dismiss"]) assert.equal((await act(other, { type })).status, 404);
});
