// Waiting room acceptance checks (spec §14 "Waiting room (M3)" and the M2
// cross-couple 404 check), run against a live server:
//   npm run dev            (in one terminal)
//   npm run test:waiting   (BASE_URL defaults to http://localhost:3000)
// Uses temporary couples C995 (A/B) and C996 (another couple), removed afterwards.
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { ObjectId, type Db, type MongoClient } from "mongodb";
import { Device, connect, createCouples, removeCouples } from "./helpers.ts";

const CODES = ["C995", "C996"];
let client: MongoClient;
let db: Db;
let A: Device, B: Device, other: Device;
const NOTE = "Can we talk about the Eid plans tonight? No rush.";

before(async () => {
  ({ client, db } = await connect());
  await createCouples(db, CODES);
  A = await new Device().login("c995-a");
  B = await new Device().login("c995-b");
  other = await new Device().login("c996-a");
});

after(async () => {
  await removeCouples(db, CODES);
  await client.close();
});

// Each test starts with no open session and nobody online.
beforeEach(async () => {
  const couple = await db.collection("couples").findOne({ code: "C995" });
  await db.collection("sessions").deleteMany({ coupleId: couple!._id });
  const ids = (await db.collection("users").find({ coupleId: couple!._id }).toArray()).map((u) => u._id);
  await db.collection("presence").deleteMany({ _id: { $in: ids } });
});

async function start(d = A, body: unknown = { topicType: "decision", note: NOTE }) {
  const res = await d.post("/api/session/start", body);
  return { res, data: await res.json() };
}
const state = async (d: Device, id: string) => (await d.req(`/api/session/${id}/state`)).json();
const doc = (id: string) => db.collection("sessions").findOne({ _id: new ObjectId(id) });
const ago = (ms: number) => new Date(Date.now() - ms);
async function setSeen(id: string, username: string, when: Date) {
  const u = await db.collection("users").findOne({ username });
  await db.collection("sessions").updateOne(
    { _id: new ObjectId(id), "participants.userId": u!._id },
    { $set: { "participants.$.lastSeenAt": when } },
  );
}

test("A starts: waiting, 'hasn't joined' data and B's presence state", async () => {
  const { res, data } = await start();
  assert.equal(res.status, 201);
  let v = await state(A, data.id);
  assert.equal(v.state, "waiting");
  assert.equal(v.startedByMe, true);
  assert.equal(v.me.joined, true);
  assert.equal(v.note, NOTE);
  assert.deepEqual([v.partner.joined, v.partner.presence], [false, "offline"]); // not logged in / not online

  await B.post("/api/presence"); // B opens Home
  v = await state(A, data.id);
  assert.deepEqual([v.partner.joined, v.partner.presence], [false, "online"]); // online but not joined

  // The partner part of the view is status only (yes/no flags, presence): no ids, timestamps or content.
  assert.deepEqual(Object.keys(v.partner).sort(), [
    "away", "checkedIn", "clarified", "confirmed", "deleteBoth", "deletedForMe", "done", "fair", "joined", "label",
    "planAgreed", "presence", "ready", "role", "saveChoice", "submitted", "wantsMore", "wantsOptions", "wantsSuggestion",
  ]);
  // Everything but the label and presence is a yes/no progress flag: no content (§8.1).
  for (const k of ["away", "checkedIn", "clarified", "confirmed", "deleteBoth", "deletedForMe", "done", "fair", "joined", "planAgreed", "ready", "submitted", "wantsMore", "wantsOptions", "wantsSuggestion"]) {
    assert.equal(typeof v.partner[k], "boolean", k);
  }
  assert.ok(["none", "save", "remember"].includes(v.partner.saveChoice), "a wrap-up choice, told to the partner (§8.4)");
  assert.ok(!JSON.stringify(v).match(/userId|lastSeenAt|joinedAt|[a-f0-9]{24}(?!")/));
});

test("B sees the invite on Home, joins, and both reach check_in within 3 s", async () => {
  const { data } = await start();
  await A.post(`/api/session/${data.id}/heartbeat`); // A is in the waiting room

  const home = await (await B.post("/api/presence")).json();
  assert.equal(home.session.id, data.id);
  assert.equal(home.session.startedByMe, false);
  assert.equal(home.session.me.joined, false);
  assert.equal(home.session.note, NOTE); // DR7: B sees A's own note
  const page = await B.req("/home");
  assert.match(await page.text(), /is waiting for you/);

  const t0 = Date.now();
  const joined = await (await B.post(`/api/session/${data.id}/join`)).json();
  assert.equal(joined.state, "check_in");
  let seenByA = "";
  while (Date.now() - t0 < 3000 && seenByA !== "check_in") seenByA = (await state(A, data.id)).state;
  assert.equal(seenByA, "check_in", "A saw check_in within 3 s");
});

test("doesn't start if B joined but went offline before A was present", async () => {
  const { data } = await start();
  await setSeen(data.id, "c995-a", ago(60_000)); // A stepped away
  const afterJoin = await (await B.post(`/api/session/${data.id}/join`)).json();
  assert.equal(afterJoin.state, "waiting");

  await setSeen(data.id, "c995-b", ago(60_000)); // then B went offline (closed the app)
  const b = await db.collection("users").findOne({ username: "c995-b" });
  await db.collection("presence").updateOne({ _id: b!._id }, { $set: { lastSeenAt: ago(60_000) } });
  await A.post(`/api/session/${data.id}/heartbeat`); // A comes back
  const v = await state(A, data.id);
  assert.equal(v.state, "waiting");
  assert.deepEqual([v.partner.joined, v.partner.presence], [true, "offline"]);

  await B.post(`/api/session/${data.id}/heartbeat`); // B is back: now both present
  assert.equal((await state(A, data.id)).state, "check_in");
});

test("Not now ends in cancelled with no content; A sees why", async () => {
  const { data } = await start();
  assert.equal((await A.post(`/api/session/${data.id}/action`, { type: "not_now" })).status, 409, "starter can't 'not now'");
  const v = await (await B.post(`/api/session/${data.id}/action`, { type: "not_now" })).json();
  assert.equal(v.state, "cancelled");
  const s = await doc(data.id);
  assert.equal(s!.noteToPartner, undefined);
  assert.equal(s!.open, undefined);
  const a = await state(A, data.id);
  assert.deepEqual([a.state, a.cancelReason, a.note], ["cancelled", "not_now", null]);
});

test("Cancel ends in cancelled with no content", async () => {
  const { data } = await start();
  assert.equal((await B.post(`/api/session/${data.id}/action`, { type: "cancel" })).status, 409, "partner can't cancel");
  const v = await (await A.post(`/api/session/${data.id}/action`, { type: "cancel" })).json();
  assert.deepEqual([v.state, v.cancelReason], ["cancelled", "cancel"]);
  assert.equal((await doc(data.id))!.noteToPartner, undefined);
  assert.equal((await B.post(`/api/session/${data.id}/join`)).status, 409, "can't join a cancelled session");
});

test("the 30-minute timeout ends in cancelled with no content", async () => {
  const { data } = await start();
  await db.collection("sessions").updateOne({ _id: new ObjectId(data.id) }, { $set: { createdAt: ago(31 * 60_000) } });
  const v = await state(B, data.id);
  assert.deepEqual([v.state, v.cancelReason], ["cancelled", "timeout"]);
  assert.equal((await doc(data.id))!.noteToPartner, undefined);
});

test("only one open session per couple", async () => {
  const first = await start();
  const second = await start(B, { topicType: "plan" });
  assert.equal(second.res.status, 409);
  assert.deepEqual(second.data, { error: "open_session", id: first.data.id });
  // Racing starts still leave one open session (unique partial index).
  await A.post(`/api/session/${first.data.id}/action`, { type: "cancel" });
  const results = await Promise.all([start(A), start(B), start(A)]);
  assert.equal(results.filter((r) => r.res.status === 201).length, 1);
  const couple = await db.collection("couples").findOne({ code: "C995" });
  assert.equal(await db.collection("sessions").countDocuments({ coupleId: couple!._id, open: true }), 1);
});

test("12 sessions in total per couple: the 13th is refused; a reset starts again from 0", async () => {
  const couple = await db.collection("couples").findOne({ code: "C995" });
  const past = (n: number, extra: object) =>
    db.collection("sessions").insertMany(Array.from({ length: n }, () => ({ coupleId: couple!._id, participants: [], createdAt: ago(60_000), ...extra })));
  await past(11, { state: "closed", startedAt: ago(60_000) });
  await past(3, { state: "cancelled" }); // invites nobody joined don't count

  const twelfth = await start();
  assert.equal(twelfth.res.status, 201, "the 12th is allowed");
  await A.post(`/api/session/${twelfth.data.id}/heartbeat`);
  assert.equal((await (await B.post(`/api/session/${twelfth.data.id}/join`)).json()).state, "check_in", "and runs normally");
  await A.post(`/api/session/${twelfth.data.id}/action`, { type: "leave" });

  for (const d of [A, B]) {
    const { res, data } = await start(d);
    assert.deepEqual([res.status, data], [403, { error: "session_limit" }]);
  }
  const theirs = await start(other);
  assert.equal(theirs.res.status, 201, "another couple is not affected");
  await other.post(`/api/session/${theirs.data.id}/action`, { type: "cancel" });

  const couples = db.collection("couples");
  await couples.updateOne({ _id: couple!._id }, { $set: { sessionLimit: 13 } });
  const raised = await start();
  assert.equal(raised.res.status, 201, "the research team raised the limit");
  await A.post(`/api/session/${raised.data.id}/action`, { type: "cancel" });

  await couples.updateOne({ _id: couple!._id }, { $set: { sessionsCountFrom: new Date() }, $unset: { sessionLimit: "" } });
  assert.equal((await start()).res.status, 201, "after a reset");
});

test("another couple gets 404 on every C995 session URL and API", async () => {
  const { data } = await start();
  const id = data.id;
  for (const [method, path] of [
    ["GET", `/api/session/${id}/state`],
    ["POST", `/api/session/${id}/join`],
    ["POST", `/api/session/${id}/heartbeat`],
    ["POST", `/api/session/${id}/action`],
    ["GET", `/session/${id}`],
  ]) {
    const res = await other.req(path, { method, body: method === "POST" ? JSON.stringify({ type: "cancel" }) : undefined });
    assert.equal(res.status, 404, `${method} ${path}`);
  }
  // Same answer as an id that doesn't exist, and as a malformed one.
  assert.equal((await other.req(`/api/session/${new ObjectId().toHexString()}/state`)).status, 404);
  assert.equal((await other.req(`/api/session/not-an-id/state`)).status, 404);
  // The other couple's Home doesn't see C995's session.
  assert.equal((await (await other.post("/api/presence")).json()).session, null);
  assert.equal((await state(A, id)).state, "waiting", "untouched");
});

test("input is validated and sign-in is required", async () => {
  assert.equal((await start(A, { topicType: "argue" })).res.status, 400);
  assert.equal((await start(A, { topicType: "plan", note: "x".repeat(281) })).res.status, 400);
  assert.equal((await new Device().post("/api/session/start", { topicType: "plan" })).status, 401);
  const { data } = await start();
  assert.equal((await new Device().req(`/api/session/${data.id}/state`)).status, 401);
});
