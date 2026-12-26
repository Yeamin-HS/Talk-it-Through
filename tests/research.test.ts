// Research instrumentation (spec §11, §8.5, M11): events everywhere (no content) and the
// admin CSV export of events and surveys. Live server, LLM_MOCK=true, ADMIN_EXPORT_TOKEN set:
//   npm run dev   then   npm run test:research
// Uses temporary couples C972 (A/B) and C971 (for a cancelled invite), removed afterwards.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ObjectId, type Db, type MongoClient } from "mongodb";
import { BASE, Device, connect, createCouples, removeCouples, waitFor, answerRound } from "./helpers.ts";

const CODES = ["C972", "C971"];
const TOKEN = (process.env.ADMIN_EXPORT_TOKEN ?? "").split("#")[0].trim();
const mark = (w: string) => `${w}${Math.random().toString(36).slice(2, 8)}`;
const PRIVATE = { side: mark("zqside"), answer: mark("zqanswer"), edit: mark("zqedit"), plan: mark("zqplan"), note: mark("zqnote") };
const COMMENT = `=HYPERLINK("x") ${mark("zqcomment")}`;
let client: MongoClient;
let db: Db;
let A: Device, B: Device;
let id = "";

before(async () => {
  ({ client, db } = await connect());
  await createCouples(db, CODES);
  A = await new Device().login("c972-a");
  B = await new Device().login("c972-b");
});
after(async () => {
  await removeCouples(db, CODES);
  await client.close();
});

const view = async (d: Device) => (await d.req(`/api/session/${id}/state`)).json();
const act = (d: Device, body: object) => d.post(`/api/session/${id}/action`, body);
const until = (d: Device, ok: (v: any) => boolean, what: string) => waitFor(() => view(d), ok, what);
const exportCsv = (query: string, headers: Record<string, string> = {}) => fetch(`${BASE}/api/admin/export?${query}`, { headers });

test("a whole session leaves an event for every §11 item, with no content", async () => {
  id = (await (await A.post("/api/session/start", { topicType: "disagreement", note: `Can we talk ${PRIVATE.note}` })).json()).id;
  await A.post(`/api/session/${id}/heartbeat`);
  await B.post(`/api/session/${id}/join`);
  await act(A, { type: "check_in", rating: 5 });
  await act(B, { type: "check_in", rating: 2 });
  await act(A, { type: "pause" });
  for (const d of [A, B]) await act(d, { type: "ready" });
  await until(A, (v) => v.state === "telling", "resumed");
  await act(A, { type: "submit_side", text: `My side ${PRIVATE.side}`, inputMode: "voice" });
  await act(B, { type: "submit_side", text: "Amar side." });
  await until(A, (v) => v.state === "clarifying", "clarifying");
  await answerRound(A, id, `Answer ${PRIVATE.answer}`);
  await answerRound(B, id);
  await act(A, { type: "more_questions", yes: true });
  await act(B, { type: "more_questions", yes: false });
  await until(A, (v) => v.me.summary, "A summary");
  await until(B, (v) => v.me.summary, "B summary");
  await act(A, { type: "explain", text: "Too strong.", reasons: ["too_strong"] });
  await until(A, (v) => !v.me.rewriting, "rewrite");
  await act(B, { type: "edit", text: `My own words ${PRIVATE.edit}` });
  await act(A, { type: "accept" });
  await act(A, { type: "reopen" });
  for (const d of [A, B]) await act(d, { type: "accept" });
  await until(A, (v) => v.state === "shared_review" && v.shared, "shared");
  await act(B, { type: "missing" });
  await act(B, { type: "accept" });
  await until(A, (v) => v.state === "shared_review" && v.shared, "shared again");
  for (const d of [A, B]) await act(d, { type: "fair" });
  for (const d of [A, B]) await act(d, { type: "want_options" });
  await until(A, (v) => v.options, "options");
  for (const d of [A, B]) await act(d, { type: "want_suggestion" });
  await until(A, (v) => v.options?.suggestion, "suggestion");
  await act(B, { type: "write_plan" });
  await act(A, { type: "plan_edit", text: `1. ${PRIVATE.plan}`, rev: 0 });
  for (const d of [A, B]) await act(d, { type: "plan_agree", rev: 1 });
  await act(A, { type: "save_choice", choice: "save" });
  for (const d of [A, B]) await act(d, { type: "finish" });
  await until(A, (v) => v.state === "closed", "closed");
  await act(A, { type: "survey", answers: [5, 4, 4, 5, 3], comment: COMMENT });
  await act(B, { type: "survey_skip" });

  const events = await db.collection("events").find({ sessionId: new ObjectId(id) }).sort({ at: 1 }).toArray();
  const names = new Set(events.map((e) => e.event));
  for (const n of [
    "session_started", "joined", "transition", "check_in", "pause", "ready", "resume", "side_submitted", "clarify_answer", "more_questions",
    "summary_explain", "summary_edit", "summary_accept", "summary_reopen", "something_missing", "fair", "want_options",
    "want_suggestion", "choice", "plan_edit", "plan_agree", "save_choice", "finish", "session_closed", "survey_submitted",
    "survey_skipped", "llm_call",
  ]) assert.ok(names.has(n), `event ${n}`);

  // Every state change, in order.
  const moves = events.filter((e) => e.event === "transition").map((e) => `${e.from}>${e.to}`);
  for (const m of [
    "waiting>check_in", "check_in>telling", "telling>paused", "paused>telling", "telling>clarifying", "clarifying>reviewing_own",
    "reviewing_own>shared_review", "shared_review>reviewing_own", "shared_review>options_shown", "options_shown>recommendation_shown",
    "recommendation_shown>planning", "planning>wrap_up", "wrap_up>closed",
  ]) assert.ok(moves.includes(m), `transition ${m}`);

  const byEvent = (n: string) => events.filter((e) => e.event === n);
  assert.ok(byEvent("joined")[0].meta.msToJoin >= 0, "time to join");
  assert.deepEqual(byEvent("pause")[0].meta, { kind: "pause", during: "telling" });
  assert.deepEqual(byEvent("clarify_answer").map((e) => [e.role, e.meta.skipped]).sort(),
    [["A", false], ["A", false], ["A", false], ["B", true], ["B", true], ["B", true]]);
  assert.deepEqual(byEvent("more_questions").map((e) => [e.role, e.meta.yes, e.meta.offer]), [["A", true, 1], ["B", false, 1]]);
  assert.deepEqual(byEvent("side_submitted").map((e) => [e.role, e.meta.inputMode]).sort(), [["A", "voice"], ["B", "typed"]]);
  assert.deepEqual(byEvent("want_options").map((e) => e.meta.taps), [1, 2], "first tap, then both");
  assert.ok(byEvent("check_in").every((e) => !("rating" in e.meta)), "never the check-in rating");

  const all = JSON.stringify(events);
  for (const m of Object.values(PRIVATE)) assert.ok(!all.includes(m), "no private words in events");
  assert.ok(!all.includes("zqcomment"), "the survey comment is in surveys only");
});

test("login, failed login, cancel and Not now are logged; usernames and passwords never are", async () => {
  await new Device().post("/api/auth/login", { username: "c972-a", password: "wrong-password-zq" });
  await new Device().login("c972-b");
  const ev = await db.collection("events").find({ coupleCode: "C972", event: { $in: ["login", "login_failed"] } }).toArray();
  assert.ok(ev.some((e) => e.event === "login_failed" && e.role === "A" && e.meta.reason === "invalid"));
  assert.ok(ev.some((e) => e.event === "login" && e.role === "B"));
  const text = JSON.stringify(ev);
  assert.ok(!text.includes("c972-a") && !text.includes("wrong-password-zq"));

  const C = await new Device().login("c971-a");
  const D = await new Device().login("c971-b");
  let sid = (await (await C.post("/api/session/start", { topicType: "plan" })).json()).id;
  await D.post(`/api/session/${sid}/action`, { type: "not_now" });
  sid = (await (await C.post("/api/session/start", { topicType: "plan" })).json()).id;
  await C.post(`/api/session/${sid}/action`, { type: "cancel" });
  const cancelled = await db.collection("events").find({ coupleCode: "C971", event: "session_cancelled" }).sort({ at: 1 }).toArray();
  assert.deepEqual(cancelled.map((e) => [e.role, e.meta.reason]), [["B", "not_now"], ["A", "cancel"]]);
});

test("the admin export: token required, CSV of events and surveys by couple code and role", async () => {
  assert.ok(TOKEN.length >= 16, "ADMIN_EXPORT_TOKEN must be set in .env.local (16+ characters)");
  for (const q of ["table=events", `table=events&token=${TOKEN}x`, "token="]) {
    assert.equal((await exportCsv(q)).status, 404, `refused: ${q.replace(TOKEN, "<token>")}`);
  }
  assert.equal((await exportCsv(`token=${encodeURIComponent(TOKEN)}&table=sessions`)).status, 400);
  assert.equal((await exportCsv(`token=${encodeURIComponent(TOKEN)}&couple=DROP`)).status, 400);

  const res = await exportCsv("table=events&couple=C972", { Authorization: `Bearer ${TOKEN}` });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type")!, /^text\/csv/);
  assert.match(res.headers.get("content-disposition")!, /talkitthrough-events-C972-/);
  const events = await res.text();
  const lines = events.replace(/^﻿/, "").trim().split("\r\n");
  assert.equal(lines[0], "at,coupleCode,role,sessionId,event,from,to,meta");
  assert.ok(lines.length > 50 && lines.slice(1).every((l) => l.includes(",C972,")), "only C972, by couple code");
  assert.ok(events.includes(",transition,waiting,check_in,"));
  for (const m of Object.values(PRIVATE)) assert.ok(!events.includes(m), "no private words in the export");

  const surveys = await (await exportCsv(`token=${encodeURIComponent(TOKEN)}&table=surveys&couple=C972`)).text();
  const rows = surveys.replace(/^﻿/, "").trim().split("\r\n");
  assert.equal(rows[0], "at,coupleCode,role,sessionId,skipped,accurate,fair,understood,easy,reliable,comment");
  assert.equal(rows.length, 3);
  assert.ok(rows[1].includes(",C972,A,") && rows[1].includes(",false,5,4,4,5,3,"));
  assert.ok(rows[1].includes(`"'=HYPERLINK(""x"")`), "a formula-looking comment can't run in a spreadsheet");
  assert.ok(rows[2].includes(",C972,B,") && rows[2].includes(",true,,,,,,"));
  assert.ok(await db.collection("events").findOne({ event: "admin_export", "meta.table": "surveys" }));
});

test("§8.5: the export reads only events and surveys", () => {
  const src = readFileSync(new URL("../lib/research/export.ts", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "");
  for (const c of ["privateEntries", "privateSummaries", "sharedViews", "optionSets", "plans", "ideaOverlaps", "aboutMe", "sessions\"", "users"]) {
    assert.ok(!src.includes(c), `export.ts must not touch ${c}`);
  }
  const collections = [...src.matchAll(/getCollection<\w+>\("(\w+)"\)/g)].map((m) => m[1]).sort();
  assert.deepEqual(collections, ["events", "surveys"]);
});
