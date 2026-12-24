// Wrap-up: save, forget, delete, purge (spec §7.3 wrap_up, §8.3, §8.4, T5, DR6, M9),
// against a live server with LLM_MOCK=true:   npm run dev   then   npm run test:wrapup
// Uses temporary couples C983 (A/B) and C982 (another couple), removed afterwards.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { ObjectId, type Db, type MongoClient } from "mongodb";
import { Device, connect, createCouples, removeCouples, waitFor } from "./helpers.ts";

const CODES = ["C983", "C982"];
const CONTENT = ["privateEntries", "privateSummaries", "sharedViews", "optionSets", "plans"];
let client: MongoClient;
let db: Db;
let A: Device, B: Device;
let id = "";

before(async () => {
  ({ client, db } = await connect());
  await createCouples(db, CODES);
  A = await new Device().login("c983-a");
  B = await new Device().login("c983-b");
  // "Remember for next time" needs "Remember past sessions" on for both (screen 21, M10).
  for (const d of [A, B]) await d.req("/api/settings", { method: "PATCH", body: JSON.stringify({ rememberPast: true }) });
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
const session = () => db.collection("sessions").findOne({ _id: sid() });
const count = async (c: string) => db.collection(c).countDocuments({ sessionId: sid() });
const counts = async (): Promise<Record<string, number>> =>
  Object.fromEntries(await Promise.all(CONTENT.map(async (c) => [c, await count(c)] as const)));
const PLAN = "1. Eid day 1 with Ammu.\n2. Decide next Eid by the 15th of Ramadan.";

/** A full session to wrap-up: options, a suggestion and an agreed plan. */
async function toWrapUp({ full = false } = {}) {
  const couple = await db.collection("couples").findOne({ code: "C983" });
  await db.collection("sessions").deleteMany({ coupleId: couple!._id, open: true });
  id = (await (await A.post("/api/session/start", { topicType: "disagreement", note: "Can we talk about Eid?" })).json()).id;
  await A.post(`/api/session/${id}/heartbeat`);
  await B.post(`/api/session/${id}/join`);
  for (const d of [A, B]) await act(d, { type: "check_in", rating: 2 });
  await act(A, { type: "submit_side", text: "Ami chai amra eksathe Eid plan kori." });
  await act(B, { type: "submit_side", text: "আমার মা এবার একা থাকবে।" });
  await until(A, (v) => v.state === "clarifying", "clarifying");
  await act(A, { type: "answer", index: 0, text: "The last minute." });
  await act(B, { type: "answer", index: 0, text: "Both." });
  await act(A, { type: "more_questions", yes: false });
  await until(A, (v) => v.me.summary, "A summary");
  await until(B, (v) => v.me.summary, "B summary");
  for (const d of [A, B]) await act(d, { type: "accept" });
  await until(A, (v) => v.state === "shared_review" && v.shared, "shared view");
  for (const d of [A, B]) await act(d, { type: "fair" });
  if (full) {
    for (const d of [A, B]) await act(d, { type: "want_options" });
    await until(A, (v) => v.options, "options");
    for (const d of [A, B]) await act(d, { type: "want_suggestion" });
    await until(A, (v) => v.options?.suggestion, "suggestion");
  }
  await act(A, { type: "write_plan" });
  await act(A, { type: "plan_edit", text: PLAN, rev: 0 });
  await act(A, { type: "plan_agree", rev: 1 });
  const b = await actJson(B, { type: "plan_agree", rev: 1 });
  assert.equal(b.state, "wrap_up");
}

test("DR6: closed without a joint save → only events (and surveys) remain; a full session stays within 11 calls", async () => {
  await toWrapUp({ full: true });
  let a = await view(A);
  assert.deepEqual([a.me.saveChoice, a.partner.saveChoice], ["none", "none"], "Don't save is the default");
  assert.ok(Object.values(await counts()).every((n) => n > 0), "content exists during wrap-up");

  a = await actJson(A, { type: "finish" });
  assert.deepEqual([a.state, a.me.done], ["wrap_up", true]);
  assert.equal((await act(A, { type: "save_choice", choice: "save" })).status, 409, "no changes after Finish");
  assert.equal((await view(B)).partner.done, true);
  const b = await actJson(B, { type: "finish" });
  assert.deepEqual([b.state, b.saved, b.shared, b.plan], ["closed", null, null, null]);

  assert.deepEqual(Object.values(await counts()), [0, 0, 0, 0, 0], "every content document deleted");
  const s = await session();
  assert.ok(!s!.open && !s!.noteToPartner && s!.closedAt, "closed, no note kept");
  const ev = await db.collection("events").findOne({ sessionId: sid(), event: "session_closed" });
  assert.equal(ev!.meta.saved, "none");

  // §9.2 budget: a full disagreement session (options and suggestion too) = 11 AI calls.
  const steps = (await db.collection("events").find({ sessionId: sid(), event: "llm_call" }).toArray()).map((c) => c.meta.step);
  assert.ok(steps.length <= 11, `${steps.length} calls: ${steps.sort().join(",")}`);
  assert.ok(!(await (await A.req("/home")).text()).includes(`/session/${id}`), "nothing listed on Home");
});

test("save needs both: one choice alone keeps nothing, and the partner is told", async () => {
  await toWrapUp();
  await act(A, { type: "save_choice", choice: "save" });
  const b = await view(B);
  assert.equal(b.partner.saveChoice, "save", "B is told A chose to save");
  await act(A, { type: "finish" });
  await act(B, { type: "finish" });
  const a = await until(A, (v) => v.state === "closed", "closed");
  assert.equal(a.saved, null);
  assert.deepEqual(Object.values(await counts()), [0, 0, 0, 0, 0]);
});

test("both save: all that both saw is kept (no TTL), private words go; Delete for me ×2 removes it", async () => {
  await toWrapUp({ full: true });
  await act(A, { type: "save_choice", choice: "save" });
  await act(B, { type: "save_choice", choice: "save" });
  await act(A, { type: "finish" });
  let b = await actJson(B, { type: "finish" });
  assert.equal(b.state, "closed");
  assert.deepEqual(b.saved, { remember: false, forgotBy: null });
  assert.equal(b.plan.text, PLAN);
  assert.ok(b.shared.A.text && b.shared.B.text, "both confirmed summaries");

  assert.deepEqual(await counts(), { privateEntries: 0, privateSummaries: 0, sharedViews: 1, optionSets: 1, plans: 1 });
  assert.ok(b.shared.agree.length && b.options.list.length && b.options.suggestion, "shared view, options and suggestion");
  for (const c of ["sharedViews", "optionSets", "plans"]) {
    assert.equal((await db.collection(c).findOne({ sessionId: sid() }))!.purgeAfter, undefined, `${c} kept: no TTL`);
  }
  assert.equal((await db.collection("events").findOne({ sessionId: sid(), event: "session_closed" }))!.meta.saved, "save");
  for (const d of [A, B]) assert.ok((await (await d.req("/home")).text()).includes(`/session/${id}`), "listed on Home");
  assert.equal((await act(A, { type: "forget" })).status, 409, "nothing to forget (not remembered)");

  // Delete for me: gone from A's list; B keeps it and is told.
  let a = await actJson(A, { type: "delete_me" });
  assert.deepEqual([a.me.deletedForMe, a.shared, a.options, a.plan], [true, null, null, null]);
  assert.ok(!(await (await A.req("/home")).text()).includes(`/session/${id}`), "not on A's Home");
  b = await view(B);
  assert.deepEqual([b.partner.deletedForMe, !!b.shared], [true, true]);
  assert.ok((await (await B.req("/home")).text()).includes(`/session/${id}`), "still on B's Home");
  assert.equal((await act(A, { type: "delete_me" })).status, 409, "once");

  b = await actJson(B, { type: "delete_me" });
  assert.deepEqual([b.saved, b.deletedForBoth], [null, true]);
  assert.deepEqual(Object.values(await counts()), [0, 0, 0, 0, 0], "deleted once both removed it");
});

test("remember for next time needs both; either can Forget this, and the other is told", async () => {
  await toWrapUp();
  await act(A, { type: "save_choice", choice: "remember" });
  await act(B, { type: "save_choice", choice: "save" });
  await act(A, { type: "finish" });
  await act(B, { type: "finish" });
  let a = await until(A, (v) => v.state === "closed", "closed");
  assert.deepEqual(a.saved, { remember: false, forgotBy: null }, "saved, but not remembered: B chose save only");

  await toWrapUp();
  for (const d of [A, B]) await act(d, { type: "save_choice", choice: "remember" });
  for (const d of [A, B]) await act(d, { type: "finish" });
  a = await until(A, (v) => v.state === "closed", "closed");
  assert.equal(a.saved.remember, true);
  const b = await actJson(B, { type: "forget" });
  assert.deepEqual(b.saved, { remember: false, forgotBy: "me" });
  a = await view(A);
  assert.deepEqual([a.saved, !!a.shared], [{ remember: false, forgotBy: "partner" }, true], "A is told; the save stays");
  assert.ok(await db.collection("events").findOne({ sessionId: sid(), event: "forget", role: "B" }));
});

test("Delete for both needs both taps, in wrap-up and on a saved session", async () => {
  await toWrapUp();
  let a = await actJson(A, { type: "delete_both" });
  assert.deepEqual([a.state, a.me.deleteBoth, a.me.saveChoice], ["wrap_up", true, "none"]);
  assert.equal((await view(B)).partner.deleteBoth, true, "B is told");
  assert.ok((await count("plans")) > 0, "one tap deletes nothing");
  const b = await actJson(B, { type: "delete_both" });
  assert.deepEqual([b.state, b.deletedForBoth], ["closed", true]);
  assert.deepEqual(Object.values(await counts()), [0, 0, 0, 0, 0]);

  // On a saved session.
  await toWrapUp();
  for (const d of [A, B]) await act(d, { type: "save_choice", choice: "save" });
  for (const d of [A, B]) await act(d, { type: "finish" });
  await until(A, (v) => v.state === "closed", "closed");
  a = await actJson(A, { type: "delete_both" });
  assert.deepEqual([a.me.deleteBoth, !!a.saved, a.deletedForBoth], [true, true, false]);
  assert.equal((await act(A, { type: "delete_both" })).status, 409, "once");
  assert.equal(await count("sharedViews"), 1, "one tap deletes nothing");
  await act(B, { type: "delete_both" });
  assert.deepEqual(Object.values(await counts()), [0, 0, 0, 0, 0]);
  assert.equal((await view(A)).deletedForBoth, true);
});

test("Delete for me in wrap-up removes my own words now, and means it isn't saved", async () => {
  await toWrapUp();
  const userA = await db.collection("users").findOne({ username: "c983-a" });
  await act(A, { type: "save_choice", choice: "save" });
  const a = await actJson(A, { type: "delete_me" });
  assert.deepEqual([a.me.deletedForMe, a.me.saveChoice], [true, "none"]);
  for (const c of ["privateEntries", "privateSummaries"]) {
    assert.equal(await db.collection(c).countDocuments({ sessionId: sid(), authorId: userA!._id }), 0, c);
  }
  assert.ok((await db.collection("privateEntries").countDocuments({ sessionId: sid() })) > 0, "B's own words are B's to delete");
  assert.equal((await act(A, { type: "save_choice", choice: "save" })).status, 409, "can't save after deleting");
  assert.equal((await view(B)).partner.deletedForMe, true, "B is told");
});

test("time rules: wrap-up closes after 10 minutes; nobody is auto-paused in wrap-up; old paused sessions close", async () => {
  await toWrapUp();
  await db.collection("sessions").updateOne({ _id: sid() }, { $set: { "participants.1.lastSeenAt": new Date(Date.now() - 5 * 60_000) } });
  assert.equal((await view(A)).state, "wrap_up", "an absent partner doesn't pause the wrap-up");
  for (const d of [A, B]) await act(d, { type: "save_choice", choice: "save" });
  await db.collection("sessions").updateOne({ _id: sid() }, { $set: { wrapUpAt: new Date(Date.now() - 11 * 60_000) } });
  const a = await view(A);
  assert.equal(a.state, "closed", "closed after 10 minutes");
  assert.ok(a.saved, "with the choices both had made");

  // A session paused for longer than its content lives (24 h) is closed, nothing kept.
  await toWrapUp();
  await act(A, { type: "pause" });
  await db.collection("sessions").updateOne({ _id: sid() }, { $set: { startedAt: new Date(Date.now() - 25 * 3_600_000) } });
  assert.equal((await view(B)).state, "closed");
  assert.deepEqual(Object.values(await counts()), [0, 0, 0, 0, 0]);
});

test("micro-survey (§11): after Finish, each partner once; the partner never sees it", async () => {
  await toWrapUp();
  const answers = [4, 5, 4, 5, 4];
  assert.equal((await act(A, { type: "survey", answers })).status, 409, "Finish first");
  let a = await actJson(A, { type: "finish" });
  assert.equal(a.me.surveyDone, false);
  assert.equal((await act(A, { type: "survey", answers: [4, 5, 4] })).status, 400, "five answers");
  assert.equal((await act(A, { type: "survey", answers: [0, 5, 4, 5, 4] })).status, 400, "1–5");
  a = await actJson(A, { type: "survey", answers, comment: "The wait felt long." });
  assert.deepEqual([a.state, a.me.surveyDone], ["wrap_up", true]);
  assert.equal((await act(A, { type: "survey_skip" })).status, 409, "once");
  let b = await view(B);
  assert.equal(b.me.surveyDone, false);
  assert.ok(!Object.keys(b.partner).some((k) => k.includes("survey")), "nothing about A's survey in B's view");

  // The close doesn't take the survey away.
  b = await actJson(B, { type: "finish" });
  assert.equal(b.state, "closed");
  b = await actJson(B, { type: "survey_skip" });
  assert.equal(b.me.surveyDone, true);

  const docs = await db.collection("surveys").find({ sessionId: sid() }).sort({ role: 1 }).toArray();
  assert.deepEqual(docs.map((d) => [d.coupleCode, d.role, d.skipped]), [["C983", "A", false], ["C983", "B", true]]);
  assert.deepEqual(docs[0].answers, { accurate: 4, fair: 5, understood: 4, easy: 5, reliable: 4 });
  assert.equal(docs[0].comment, "The wait felt long.");
  assert.ok(!("userId" in docs[0]) && !("answers" in docs[1]));
  assert.ok(await db.collection("events").findOne({ sessionId: sid(), event: "survey_submitted", role: "A" }));
  assert.ok(await db.collection("events").findOne({ sessionId: sid(), event: "survey_skipped", role: "B" }));
  const other = await new Device().login("c982-a");
  assert.equal((await act(other, { type: "survey_skip" })).status, 404);
});

test("memory (T5, G12): a session both chose to remember feeds the next one's shared steps, until either forgets it", async () => {
  await toWrapUp();
  for (const d of [A, B]) await act(d, { type: "save_choice", choice: "remember" });
  for (const d of [A, B]) await act(d, { type: "finish" });
  await until(A, (v) => v.state === "closed", "closed");
  const remembered = id;

  await toWrapUp({ full: true });
  const used = async () =>
    (await db.collection("events").find({ sessionId: sid(), event: "memory_used" }).toArray()).map((e) => e.meta.step).sort();
  assert.deepEqual(await used(), ["options", "recommend", "shared_view"], "used by the shared steps only");
  assert.equal((await view(B)).memory.id, remembered, "both are told");
  const events = JSON.stringify(await db.collection("events").find({ sessionId: sid(), event: "memory_used" }).toArray());
  assert.ok(!events.includes("confirmed summary"), "no content in the log");

  // Either partner forgets it → not used any more.
  id = remembered;
  await act(B, { type: "forget" });
  await toWrapUp({ full: true });
  assert.deepEqual(await used(), []);
  assert.equal((await view(A)).memory, null);
});

test("input is validated; wrong states refused; another couple gets 404", async () => {
  await toWrapUp();
  assert.equal((await act(A, { type: "save_choice", choice: "forever" })).status, 400);
  assert.equal((await act(A, { type: "forget" })).status, 409, "only on a remembered session");
  const other = await new Device().login("c982-a");
  for (const body of [{ type: "finish" }, { type: "delete_both" }, { type: "delete_me" }, { type: "save_choice", choice: "save" }]) {
    assert.equal((await act(other, body)).status, 404);
  }
  assert.equal((await other.req(`/session/${id}`)).status, 404);
  for (const d of [A, B]) await act(d, { type: "finish" });
  await until(A, (v) => v.state === "closed", "closed");
  assert.equal((await act(A, { type: "delete_me" })).status, 409, "nothing saved, nothing to delete");
  assert.equal((await act(A, { type: "finish" })).status, 409);
});
