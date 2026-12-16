// Session state machine, sync, pause and leave (spec §7.2, §7.3, M4), run
// against a live server:   npm run dev   then   npm run test:session
// Uses temporary couples C994 (A/B) and C993 (another couple), removed afterwards.
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { ObjectId, type Db, type MongoClient } from "mongodb";
import { Device, connect, createCouples, removeCouples } from "./helpers.ts";
import { ACTIVE_STATES } from "../lib/session/machine.ts";

const CODES = ["C994", "C993"];
let client: MongoClient;
let db: Db;
let A: Device, B: Device, other: Device;
let id = "";

before(async () => {
  ({ client, db } = await connect());
  await createCouples(db, CODES);
  A = await new Device().login("c994-a");
  B = await new Device().login("c994-b");
  other = await new Device().login("c993-a");
});
after(async () => {
  await removeCouples(db, CODES);
  await client.close();
});

const view = async (d: Device) => (await d.req(`/api/session/${id}/state`)).json();
const act = (d: Device, body: object) => d.post(`/api/session/${id}/action`, body);
const beat = (d: Device) => d.post(`/api/session/${id}/heartbeat`);
const sessions = () => db.collection("sessions");
async function setSeen(username: string, msAgo: number) {
  const u = await db.collection("users").findOne({ username });
  await sessions().updateOne(
    { _id: new ObjectId(id), "participants.userId": u!._id },
    { $set: { "participants.$.lastSeenAt": new Date(Date.now() - msAgo) } },
  );
}

// Each test: a fresh session where both have joined → check_in.
beforeEach(async () => {
  const couple = await db.collection("couples").findOne({ code: "C994" });
  await sessions().deleteMany({ coupleId: couple!._id });
  const res = await A.post("/api/session/start", { topicType: "disagreement", note: "Can we talk tonight?" });
  id = (await res.json()).id;
  await beat(A);
  const v = await (await B.post(`/api/session/${id}/join`)).json();
  assert.equal(v.state, "check_in");
});

test("check-in: the rating stays private; both done → telling", async () => {
  let a = await (await act(A, { type: "check_in", rating: 4 })).json();
  assert.deepEqual([a.state, a.me.checkIn, a.step], ["check_in", 4, 1]);

  const b = await view(B);
  assert.equal(b.partner.checkedIn, true);
  assert.equal(b.me.checkIn, null);
  assert.ok(!("checkIn" in b.partner), "no rating field for the partner");
  assert.ok(!JSON.stringify(b).includes('"rating"'), "no rating anywhere in B's view");

  const done = await (await act(B, { type: "check_in", rating: 2 })).json();
  assert.deepEqual([done.state, done.step], ["telling", 2]);
  a = await view(A);
  assert.equal(a.state, "telling");
});

test("check-in input is validated and only allowed once", async () => {
  assert.equal((await act(A, { type: "check_in", rating: 6 })).status, 400);
  assert.equal((await act(A, { type: "check_in", rating: 2, cooldown: true })).status, 409, "cool-down needs high tension");
  assert.equal((await act(A, { type: "check_in", rating: 3 })).status, 200);
  assert.equal((await act(A, { type: "check_in", rating: 1 })).status, 409, "only once");
});

test("cool-down: high tension pauses both; both ready → back to check_in", async () => {
  const a = await (await act(A, { type: "check_in", rating: 5, cooldown: true })).json();
  assert.equal(a.state, "paused");
  assert.deepEqual([a.pause.kind, a.pause.byMe, a.pause.resumeTo], ["cooldown", true, "check_in"]);
  const b = await view(B);
  assert.deepEqual([b.state, b.pause.kind, b.pause.byMe], ["paused", "cooldown", false]);
  assert.ok(!JSON.stringify(b).includes('"rating"'));

  await beat(B);
  assert.equal((await (await act(A, { type: "ready" })).json()).state, "paused", "one ready is not enough");
  const back = await (await act(B, { type: "ready" })).json();
  assert.equal(back.state, "check_in");
  assert.equal(back.pause, null);
  assert.equal(back.partner.checkedIn, true, "A's check-in was kept");
  assert.equal((await (await act(B, { type: "check_in", rating: 1 })).json()).state, "telling");
});

test("either partner can pause and leave in every active state; resume needs both", async () => {
  for (const state of ACTIVE_STATES) {
    await sessions().updateOne({ _id: new ObjectId(id) }, { $set: { state }, $unset: { pause: "", prevState: "" } });
    for (const [who, partner, action] of [[A, B, "pause"], [B, A, "leave"]] as const) {
      await beat(A);
      await beat(B);
      const p = await (await act(who, { type: action })).json();
      assert.deepEqual([p.state, p.pause.kind, p.pause.resumeTo], ["paused", action, state], `${action} in ${state}`);
      await act(partner, { type: "ready" });
      const back = await (await act(who, { type: "ready" })).json();
      assert.equal(back.state, state, `resume to ${state}`);
      assert.deepEqual([back.me.ready, back.partner.ready], [false, false], "ready flags cleared");
    }
  }
});

test("Leave pauses gently; the partner sees who left, and the leaver can come back", async () => {
  await act(A, { type: "leave" });
  const b = await view(B);
  assert.deepEqual([b.state, b.pause.kind, b.pause.byMe], ["paused", "leave", false]);
  // A's Home still offers the open session.
  const home = await (await A.post("/api/presence")).json();
  assert.deepEqual([home.session.id, home.session.state], [id, "paused"]);
  // Leaving again while paused (B) is allowed; the session stays paused.
  assert.equal((await (await act(B, { type: "leave" })).json()).state, "paused");
});

test("offline: notice after 45 s, auto-pause after 2 minutes, then resume", async () => {
  await setSeen("c994-b", 50_000);
  let a = await view(A);
  assert.deepEqual([a.state, a.partner.away], ["check_in", true], "45 s → 'seems to be offline'");

  await setSeen("c994-b", 130_000);
  a = await view(A);
  assert.deepEqual([a.state, a.pause.kind, a.pause.byMe], ["paused", "offline", false]);

  await beat(B); // B is back
  await act(A, { type: "ready" });
  assert.equal((await (await act(B, { type: "ready" })).json()).state, "check_in");
});

test("resume needs both present: a ready partner who went away blocks it", async () => {
  await act(A, { type: "pause" });
  await act(B, { type: "ready" });
  await setSeen("c994-b", 30_000); // B ready but not present any more
  assert.equal((await (await act(A, { type: "ready" })).json()).state, "paused");
  await beat(B);
  assert.equal((await view(A)).state, "check_in");
});

test("actions are refused in the wrong state", async () => {
  assert.equal((await act(A, { type: "ready" })).status, 409, "ready when not paused");
  assert.equal((await act(A, { type: "cancel" })).status, 409, "cancel after start");
  await act(A, { type: "check_in", rating: 1 });
  await act(B, { type: "check_in", rating: 1 }); // → telling
  assert.equal((await act(A, { type: "check_in", rating: 1 })).status, 409, "check-in after check_in");
  assert.equal((await act(A, { type: "dance" })).status, 400);

  const couple = await db.collection("couples").findOne({ code: "C994" });
  await sessions().deleteMany({ coupleId: couple!._id });
  id = (await (await A.post("/api/session/start", { topicType: "plan" })).json()).id;
  for (const type of ["pause", "leave", "ready"]) assert.equal((await act(A, { type })).status, 409, `${type} while waiting`);
});

test("/state?since=<version> answers 'unchanged' until something happens", async () => {
  const v = await view(A);
  const same = await (await A.req(`/api/session/${id}/state?since=${v.version}`)).json();
  assert.deepEqual(Object.keys(same).sort(), ["away", "presence", "unchanged", "version"]);
  assert.equal(same.unchanged, true);
  await act(B, { type: "check_in", rating: 2 });
  const changed = await (await A.req(`/api/session/${id}/state?since=${v.version}`)).json();
  assert.equal(changed.unchanged, undefined);
  assert.ok(changed.version > v.version);
  assert.equal(changed.partner.checkedIn, true);
});

test("another couple gets 404 for every action", async () => {
  for (const type of ["check_in", "pause", "leave", "ready"]) {
    const res = await other.post(`/api/session/${id}/action`, { type, rating: 3 });
    assert.equal(res.status, 404, type);
  }
  assert.equal((await other.req(`/api/session/${id}/state?since=1`)).status, 404);
  assert.equal((await view(A)).state, "check_in", "untouched");
});
