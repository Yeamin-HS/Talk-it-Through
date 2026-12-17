// Voice input (spec DR4, DR8, §8.6, M10): "Hold to speak" → transcribe, against a live
// server with LLM_MOCK=true (the mock transcribes every note as the same sentence).
//   npm run dev   then   npm run test:voice
// Uses temporary couples C978 (A/B) and C977 (another couple), removed afterwards.
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { ObjectId, type Db, type MongoClient } from "mongodb";
import { Device, connect, createCouples, removeCouples } from "./helpers.ts";

const CODES = ["C978", "C977"];
const MARK = `zqaudio${Math.random().toString(36).slice(2, 8)}`;
const AUDIO = Buffer.from(`RIFF-fake-audio-${MARK}-`.repeat(40)); // the server never looks inside it in mock mode
let client: MongoClient;
let db: Db;
let A: Device, B: Device;
let id = "";

before(async () => {
  ({ client, db } = await connect());
  await createCouples(db, CODES);
  A = await new Device().login("c978-a");
  B = await new Device().login("c978-b");
});
after(async () => {
  await db.collection("devFlags").deleteOne({ _id: "llm_fail" as never });
  await removeCouples(db, CODES);
  await client.close();
});

const view = async (d: Device) => (await d.req(`/api/session/${id}/state`)).json();
const act = (d: Device, body: object) => d.post(`/api/session/${id}/action`, body);
const speak = (d: Device, body: Buffer = AUDIO, type = "audio/webm") =>
  d.req(`/api/session/${id}/transcribe`, { method: "POST", body: Uint8Array.from(body), headers: { "Content-Type": type } });
const sid = () => new ObjectId(id);

beforeEach(async () => {
  await db.collection("devFlags").deleteOne({ _id: "llm_fail" as never });
  const couple = await db.collection("couples").findOne({ code: "C978" });
  await db.collection("sessions").deleteMany({ coupleId: couple!._id });
  id = (await (await A.post("/api/session/start", { topicType: "disagreement" })).json()).id;
  await A.post(`/api/session/${id}/heartbeat`);
  await B.post(`/api/session/${id}/join`);
  for (const d of [A, B]) await act(d, { type: "check_in", rating: 2 });
});

test("a voice note becomes text for my own draft; the audio is never stored or logged (§8.6)", async () => {
  const res = await speak(A, AUDIO, "audio/webm;codecs=opus");
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { text: "Ami chai amra eksathe plan kori, last minute e na." });

  // Nothing stored: no entry, and the audio (or its base64) is nowhere in the database.
  assert.equal(await db.collection("privateEntries").countDocuments({ sessionId: sid() }), 0, "the draft isn't stored");
  const b64 = AUDIO.toString("base64").slice(0, 40);
  for (const c of ["events", "sessions", "privateEntries", "llmUsage"]) {
    const all = JSON.stringify(await db.collection(c).find(c === "sessions" ? { _id: sid() } : c === "llmUsage" ? {} : { sessionId: sid() }).toArray());
    assert.ok(!all.includes(MARK) && !all.includes(b64), `no audio in ${c}`);
  }
  const call = await db.collection("events").findOne({ sessionId: sid(), event: "llm_call", "meta.step": "transcribe" });
  assert.equal(call!.meta.mock, true);
  const ev = await db.collection("events").findOne({ sessionId: sid(), event: "voice_transcribed" });
  assert.deepEqual([ev!.role, ev!.meta], ["A", { bytes: AUDIO.length, empty: false }]);

  // Nothing reaches the partner.
  assert.ok(!JSON.stringify(await view(B)).includes("Ami chai amra eksathe plan kori"));
});

test("a side that was (partly) spoken is stored and logged as voice input (§11)", async () => {
  await act(A, { type: "submit_side", text: "Ami chai amra eksathe plan kori.", inputMode: "voice" });
  await act(B, { type: "submit_side", text: "Typed side." });
  const entries = await db.collection("privateEntries").find({ sessionId: sid(), kind: "side" }).sort({ createdAt: 1 }).toArray();
  assert.deepEqual(entries.map((e) => e.inputMode), ["voice", "typed"]);
  const logged = await db.collection("events").find({ sessionId: sid(), event: "side_submitted" }).sort({ at: 1 }).toArray();
  assert.deepEqual(logged.map((e) => [e.role, e.meta.inputMode]), [["A", "voice"], ["B", "typed"]]);
  assert.equal((await act(A, { type: "submit_side", text: "x", inputMode: "sung" })).status, 400);
});

test("only for my own draft while I'm writing it; only audio, under the size limit", async () => {
  assert.equal((await speak(A, AUDIO, "text/plain")).status, 415);
  assert.equal((await speak(A, Buffer.alloc(0))).status, 400);
  assert.equal((await speak(A, Buffer.alloc(2_000_001))).status, 413);
  await act(A, { type: "submit_side", text: "done" });
  assert.equal((await speak(A)).status, 409, "after sharing");
  assert.equal((await speak(B)).status, 200, "B is still writing");

  const other = await new Device().login("c977-a");
  assert.equal((await speak(other)).status, 404, "another couple");
  assert.equal((await speak(new Device())).status, 401, "signed out");
});

test("§9.3: when the assistant can't be reached, a short-break answer and the draft stays", async () => {
  await db.collection("devFlags").replaceOne({ _id: "llm_fail" as never }, { remaining: 8, retryDelay: "0.01s" }, { upsert: true });
  assert.equal((await speak(A)).status, 503);
  await db.collection("devFlags").deleteOne({ _id: "llm_fail" as never });
  assert.equal((await speak(A)).status, 200);
});
