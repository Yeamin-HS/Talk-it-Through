// Settings (screen 21; spec DR8, DR9, DR10, T4, T5, G17, M10), against a live server with
// LLM_MOCK=true:   npm run dev   then   npm run test:settings
// Uses temporary couples C976 (A/B) and C975 (another couple), removed afterwards.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { ObjectId, type Db, type MongoClient } from "mongodb";
import { Device, connect, createCouples, removeCouples, waitFor } from "./helpers.ts";

const CODES = ["C976", "C975"];
const ABOUT = `I get quiet when I'm upset zqabout${Math.random().toString(36).slice(2, 7)}.`;
let client: MongoClient;
let db: Db;
let A: Device, B: Device;
let id = "";

before(async () => {
  ({ client, db } = await connect());
  await createCouples(db, CODES);
  A = await new Device().login("c976-a");
  B = await new Device().login("c976-b");
});
after(async () => {
  await removeCouples(db, CODES);
  await client.close();
});

const patch = (d: Device, body: unknown) => d.req("/api/settings", { method: "PATCH", body: JSON.stringify(body) });
const me = async (d: Device) => (await (await d.req("/api/auth/me")).json());
const view = async (d: Device) => (await d.req(`/api/session/${id}/state`)).json();
const act = (d: Device, body: object) => d.post(`/api/session/${id}/action`, body);
const until = (d: Device, ok: (v: any) => boolean, what: string) => waitFor(() => view(d), ok, what);
const userA = () => db.collection("users").findOne({ username: "c976-a" });

test("each setting is saved for this user only; invalid input refused", async () => {
  const defaults = (await me(B)).settings;
  for (const body of [{ outputLanguage: "bangla" }, { tone: "advisor" }, { notifications: "off" }, { rememberPast: true }]) {
    assert.equal((await patch(A, body)).status, 200, JSON.stringify(body));
  }
  const s = (await me(A)).settings;
  assert.deepEqual([s.outputLanguage, s.tone, s.notifications, s.rememberPast], ["bangla", "advisor", "off", true]);
  assert.deepEqual((await me(B)).settings, defaults, "the partner's settings don't change");

  for (const body of [{}, { tone: "harsh" }, { outputLanguage: "french" }, { rememberPast: "yes" }, { aboutMe: "x".repeat(501) }, { role: "B" }]) {
    assert.equal((await patch(A, body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await patch(new Device(), { tone: "friend" })).status, 401);

  const logged = await db.collection("events").find({ event: "settings_changed", coupleCode: "C976" }).toArray();
  assert.deepEqual(logged.map((e) => e.meta.field).sort(), ["notifications", "outputLanguage", "rememberPast", "tone"]);
});

test("T4: About-me notes are private: only their writer sees them, and the log holds no text", async () => {
  assert.equal((await patch(A, { aboutMe: ABOUT })).status, 200);
  const doc = await db.collection("aboutMe").findOne({ userId: (await userA())!._id });
  assert.equal(doc!.notes, ABOUT);
  assert.ok((await (await A.req("/settings")).text()).includes(ABOUT.split("zq")[1]), "A sees their own note");

  const marker = ABOUT.split("zq")[1];
  const seen = [
    await (await B.req("/settings")).text(),
    await (await B.req("/home")).text(),
    await (await B.req("/api/auth/me")).text(),
    await (await B.post("/api/presence")).text(),
  ].join("");
  assert.ok(!seen.includes(marker), "never reaches the partner");
  const events = JSON.stringify(await db.collection("events").find({ coupleCode: "C976" }).toArray());
  assert.ok(!events.includes(marker), "no About-me text in events");
  assert.ok(await db.collection("events").findOne({ coupleCode: "C976", "meta.field": "aboutMe", "meta.value": "set" }));

  assert.equal((await patch(A, { aboutMe: "" })).status, 200);
  assert.equal(await db.collection("aboutMe").countDocuments({ userId: (await userA())!._id }), 0, "clearing deletes it");
});

/** A plan-together session through to wrap-up (the shortest full session). */
async function toWrapUp() {
  const couple = await db.collection("couples").findOne({ code: "C976" });
  await db.collection("sessions").deleteMany({ coupleId: couple!._id, open: true });
  id = (await (await A.post("/api/session/start", { topicType: "plan" })).json()).id;
  await A.post(`/api/session/${id}/heartbeat`);
  await B.post(`/api/session/${id}/join`);
  for (const d of [A, B]) await act(d, { type: "check_in", rating: 2 });
  for (const d of [A, B]) await act(d, { type: "submit_side", text: "Visit Amma" });
  await until(A, (v) => v.ideas, "ideas");
  await act(A, { type: "use_suggested_plan" });
  for (const d of [A, B]) await act(d, { type: "plan_agree", rev: 0 });
  await until(A, (v) => v.state === "wrap_up", "wrap-up");
}
const used = async () => db.collection("events").countDocuments({ sessionId: new ObjectId(id), event: "memory_used" });

test("T5: \"Remember past sessions\" is off by default and needs both; turning it off stops the use of memory", async () => {
  await patch(A, { rememberPast: true });
  await patch(B, { rememberPast: false });
  await toWrapUp();
  assert.equal((await view(A)).canRemember, false, "only A turned it on");
  assert.equal((await act(A, { type: "save_choice", choice: "remember" })).status, 409);

  await patch(B, { rememberPast: true });
  assert.equal((await view(A)).canRemember, true);
  for (const d of [A, B]) assert.equal((await act(d, { type: "save_choice", choice: "remember" })).status, 200);
  for (const d of [A, B]) await act(d, { type: "finish" });
  await until(A, (v) => v.state === "closed", "closed");
  const remembered = id;

  // Both on → the next session's shared step uses it, and both are told.
  await toWrapUp();
  assert.equal(await used(), 1, "plan_overlap used the remembered session");
  for (const d of [A, B]) await act(d, { type: "finish" });

  // Either turns it off → not used any more; the save itself stays.
  await patch(B, { rememberPast: false });
  await toWrapUp();
  assert.equal(await used(), 0);
  assert.equal((await view(A)).memory, null);
  const saved = await db.collection("sessions").findOne({ _id: new ObjectId(remembered) });
  assert.equal(saved!.saved.remember, true, "the save stays, unused");
});
