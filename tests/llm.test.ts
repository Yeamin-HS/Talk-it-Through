// LLM layer (spec §9.2, §9.3, M5): mock mode, retry, fallback, daily budget,
// pacing and content-free logging. No network: a fake transport (or a fake fetch)
// stands in for OpenRouter. Needs the database (llmUsage, llmPace, events).
//   npm run test:llm
import { after, before, beforeEach, test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { connect } from "./helpers.ts";
import type { Db, MongoClient } from "mongodb";
import {
  LlmHttpError, LlmUnavailable, assistantResting, callLLM, modelsFor, quotaDay, setTransportForTests, type Transport,
} from "../lib/llm/provider.ts";
import { SCHEMAS, STEPS } from "../lib/llm/schemas.ts";
import { buildPrompt } from "../lib/llm/prompts/index.ts";
import { mockOutput } from "../lib/llm/mocks.ts";
import { detectLanguage } from "../lib/llm/language.ts";
import { overlapsPrivate } from "../lib/llm/overlap.ts";
import { screenText } from "../lib/safety/keywords.ts";
import { closeDb } from "../lib/db.ts";

const MAIN = `test-main-${process.pid}`;
const FALLBACK = `test-fallback-${process.pid}`;
const SECRET = "zebra-umbrella-private-words";
const reader = { language: "mixed", tone: "friend" } as const;
const input = { topic: "disagreement", side: `My side: ${SECRET}`, reader } as const;
const GOOD = JSON.stringify({ questions: [] });
const err429 = (delay = "0.01s") => ({ status: 429, body: JSON.stringify({ error: { details: [{ retryDelay: delay }] } }) });

let client: MongoClient;
let db: Db;
const env = { ...process.env };

before(async () => {
  ({ client, db } = await connect());
});
after(async () => {
  setTransportForTests(null);
  Object.assign(process.env, env);
  await cleanup();
  await client.close();
  await closeDb();
});
beforeEach(async () => {
  Object.assign(process.env, {
    OPENROUTER_MODEL: MAIN, OPENROUTER_FALLBACK_MODEL: FALLBACK, OPENROUTER_CHECK_MODEL: "", LLM_OPENROUTER_DAILY_BUDGET: "18", LLM_OPENROUTER_RPM: "4",
  });
  await cleanup();
});
async function cleanup() {
  for (const m of [MAIN, FALLBACK]) {
    await db.collection("llmUsage").deleteMany({ model: m });
    await db.collection("llmPace").deleteOne({ _id: m as never });
    await db.collection("events").deleteMany({ $or: [{ "meta.model": m }, { "meta.models": m }] });
  }
}

/** A fake model: each call takes the next scripted reply for its model. */
function script(replies: Record<string, ({ status: number; body: string } | string)[]>) {
  const calls: string[] = [];
  const t: Transport = async ({ model }) => {
    calls.push(model);
    const next = replies[model]?.shift() ?? GOOD;
    if (typeof next !== "string") throw new LlmHttpError(next.status, next.body);
    return { text: next, tokensIn: 10, tokensOut: 5 };
  };
  setTransportForTests(t);
  return calls;
}

test("mocks are schema-valid for every step and use no quota", async () => {
  setTransportForTests(null);
  process.env.LLM_MOCK = "true";
  const inputs: Record<string, unknown> = {
    put_into_words: { topic: "plan", draft: "ami chai amra eksathe thik kori", reader },
    clarify: input,
    clarify_more: { ...input, answers: [], count: 3 },
    summarize_own: { ...input, answers: [] },
    rewrite_own: { topic: "plan", summary: mockOutput("summarize_own", {} as never), explain: "x", reasons: [], reader },
    shared_view: { topic: "plan", a: { name: "A", summary: "x", reader }, b: { name: "B", summary: "y", reader } },
    entry_check: { text: "hello" },
    options: {},
    recommend: {},
    plan_tidy: { topic: "plan", plan: "eid day 1 ammu, day 2 rafi's family", reader },
  };
  for (const step of STEPS) {
    assert.ok(SCHEMAS[step].safeParse(mockOutput(step, inputs[step] as never)).success, step);
  }
  const before = await db.collection("llmUsage").countDocuments({ day: quotaDay() });
  const out = await callLLM("clarify", input);
  assert.equal(out.questions.length, 3);
  assert.equal(await db.collection("llmUsage").countDocuments({ day: quotaDay() }), before, "no llmUsage written");
  assert.equal(await db.collection("llmUsage").countDocuments({ model: MAIN }), 0);
});

test("429 is retried (respecting retryDelay) and then succeeds", async () => {
  const calls = script({ [MAIN]: [err429(), err429()] });
  const out = await callLLM("clarify", input);
  assert.deepEqual(out, { questions: [] });
  assert.deepEqual(calls, [MAIN, MAIN, MAIN]);
  const ok = await db.collection("events").findOne({ event: "llm_call", "meta.model": MAIN, "meta.ok": true });
  assert.equal(ok?.meta.retries, 2);
  assert.equal(await db.collection("events").countDocuments({ event: "llm_429", "meta.model": MAIN }), 2);
  assert.equal((await db.collection("llmUsage").findOne({ model: MAIN }))?.count, 3, "every attempt counts toward the budget");
});

test("main keeps failing → fallback model; both fail → LlmUnavailable", async () => {
  process.env.LLM_OPENROUTER_RPM = "20"; // 13 calls in this test
  const fail = Array.from({ length: 4 }, () => err429());
  let calls = script({ [MAIN]: [...fail] });
  await callLLM("clarify", input);
  assert.deepEqual(calls, [MAIN, MAIN, MAIN, MAIN, FALLBACK], "1 try + 3 retries, then fallback");
  assert.equal(await db.collection("events").countDocuments({ event: "llm_fallback", "meta.model": FALLBACK }), 1);

  calls = script({ [MAIN]: [...fail], [FALLBACK]: [...fail] });
  await assert.rejects(callLLM("clarify", input), LlmUnavailable);
  assert.equal(calls.length, 8);
});

test("a long retryDelay skips straight to the fallback", async () => {
  const calls = script({ [MAIN]: [err429("40s")] });
  await callLLM("clarify", input);
  assert.deepEqual(calls, [MAIN, FALLBACK]);
});

test("invalid output is retried once, then the fallback is used", async () => {
  const calls = script({ [MAIN]: ["{not json", JSON.stringify({ questions: "nope" })] });
  await callLLM("clarify", input);
  assert.deepEqual(calls, [MAIN, MAIN, FALLBACK]);
});

test("daily budget reached → skip to the fallback without calling the main model", async () => {
  process.env.LLM_OPENROUTER_DAILY_BUDGET = "3";
  await db.collection("llmUsage").insertOne({ _id: `${quotaDay()}|${MAIN}` as never, day: quotaDay(), model: MAIN, count: 3 });
  const calls = script({});
  await callLLM("clarify", input);
  assert.deepEqual(calls, [FALLBACK]);
  assert.equal(await db.collection("events").countDocuments({ event: "llm_budget_skip", "meta.model": MAIN }), 1);
});

test("§9.3.5: the assistant rests only when both models' budgets are spent, until the quota resets", async () => {
  process.env.LLM_OPENROUTER_DAILY_BUDGET = "3";
  process.env.LLM_QUOTA_RESET_UTC = "08:00";
  script({});
  const spend = (model: string) =>
    db.collection("llmUsage").insertOne({ _id: `${quotaDay()}|${model}` as never, day: quotaDay(), model, count: 3 });
  assert.equal(await assistantResting(), null);
  await spend(MAIN);
  assert.equal(await assistantResting(), null, "the fallback still has calls");
  await spend(FALLBACK);
  const until = await assistantResting();
  assert.ok(until, "both spent → resting");
  const ms = until.getTime() - Date.now();
  assert.ok(ms > 0 && ms <= 24 * 3_600_000, "resets within a day");
  assert.equal(until.getUTCHours(), 8);
  assert.equal(until.getUTCMinutes(), 0);
});

test("memory (T5): a remembered session reaches the shared prompts only when given", () => {
  const people = { a: { name: "Rafi", summary: "I want x.", reader }, b: { name: "Nusrat", summary: "I want y.", reader } };
  const without = buildPrompt("shared_view", { topic: "disagreement", ...people });
  assert.ok(!without.user.includes("<remembered>") && !without.system.includes("remembered"));
  const withMem = buildPrompt("shared_view", { topic: "disagreement", ...people, memory: "Their plan: visit Ammu first." });
  assert.ok(withMem.user.includes("<remembered>\nTheir plan: visit Ammu first.\n</remembered>"));
  assert.ok(withMem.system.includes("Use it only as background"));
  const insights = { agree: [], differ: [], misunderstandings: [] };
  const opts = buildPrompt("options", { topic: "decision", ...people, insights, memory: "M" });
  assert.ok(opts.user.includes("<remembered>") && opts.system.includes("background"));
});

test("OpenRouter request: JSON schema, no data collection, Retry-After respected, fenced JSON read", async () => {
  const OR = `test-or-main-${process.pid}`;
  const CHECK = `test-or-check-${process.pid}`;
  const realFetch = globalThis.fetch;
  Object.assign(process.env, { OPENROUTER_MODEL: OR, OPENROUTER_FALLBACK_MODEL: "", OPENROUTER_API_KEY: "test-key", LLM_MOCK: "false" });
  const sent: { url: string; auth: string; body: Record<string, any> }[] = [];
  const replies = [
    new Response('{"error":{"message":"rate limited"}}', { status: 429, headers: { "retry-after": "0.01" } }),
    new Response(JSON.stringify({
      choices: [{ message: { content: '```json\n{"questions":[]}\n```' } }],
      usage: { prompt_tokens: 12, completion_tokens: 3 },
    })),
  ];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    sent.push({ url, auth: new Headers(init.headers).get("authorization") ?? "", body: JSON.parse(String(init.body)) });
    return replies.shift()!;
  }) as typeof fetch;
  setTransportForTests(null);
  try {
    assert.deepEqual(modelsFor("clarify"), [OR]);
    assert.deepEqual(modelsFor("entry_check"), [OR], "no OPENROUTER_CHECK_MODEL → main model");
    process.env.OPENROUTER_CHECK_MODEL = CHECK;
    assert.deepEqual(modelsFor("entry_check"), [CHECK]);
    assert.deepEqual(modelsFor("clarify"), [OR], "the check model is for entry_check only");
    assert.deepEqual(await callLLM("clarify", input), { questions: [] });
    assert.equal(sent.length, 2, "the 429 is retried");
    const { url, auth, body } = sent[1];
    assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
    assert.equal(auth, "Bearer test-key");
    assert.equal(body.model, OR);
    assert.equal(body.messages[0].role, "system");
    assert.equal(body.response_format.type, "json_schema");
    assert.equal(body.provider.data_collection, "deny");
    const ok = await db.collection("events").findOne({ event: "llm_call", "meta.model": OR, "meta.ok": true });
    assert.equal(ok?.meta.tokensIn, 12);
    assert.ok(!JSON.stringify(ok).includes(SECRET), "no content in the log");
  } finally {
    globalThis.fetch = realFetch;
    for (const k of ["OPENROUTER_API_KEY", "OPENROUTER_CHECK_MODEL"]) delete process.env[k];
    process.env.LLM_MOCK = "true";
    await db.collection("llmUsage").deleteMany({ model: OR });
    await db.collection("llmPace").deleteOne({ _id: OR as never });
    await db.collection("events").deleteMany({ "meta.model": OR });
  }
});

test("pacing: a full minute waits for the oldest slot to free up", async () => {
  process.env.LLM_OPENROUTER_RPM = "2";
  const now = Date.now();
  await db.collection("llmPace").insertOne({
    _id: MAIN as never,
    calls: [{ at: new Date(now - 59_000), id: "x" }, { at: new Date(now - 10_000), id: "y" }],
  });
  script({});
  const t0 = Date.now();
  await callLLM("clarify", input);
  const waited = Date.now() - t0;
  assert.ok(waited >= 700 && waited < 5_000, `waited ${waited} ms for the slot`);
  const pace = await db.collection("llmPace").findOne({ _id: MAIN as never });
  assert.equal(pace?.calls.length, 2, "old call dropped, new one added");
});

test("logs never contain prompt or response text", async () => {
  script({ [MAIN]: [err429(), JSON.stringify({ questions: [{ text: `Q ${SECRET}?`, replies: [] }] })] });
  await callLLM("clarify", input);
  const events = await db.collection("events").find({ "meta.model": { $in: [MAIN, FALLBACK] } }).toArray();
  assert.ok(events.length >= 2);
  assert.ok(!JSON.stringify(events).includes(SECRET));
  for (const e of events.filter((e) => e.event === "llm_call")) {
    for (const k of ["step", "model", "latencyMs", "tokensIn", "tokensOut", "retries", "fallback"]) assert.ok(k in e.meta, k);
  }
});

test("the facilitator answers in the language they wrote in; shared text is always English (DR8)", () => {
  const { messages } = JSON.parse(readFileSync(new URL("./fixtures/mixed_language.json", import.meta.url), "utf8"));
  for (const m of messages as { id: string; script: string; text: string }[]) {
    assert.equal(detectLanguage(m.text), m.script === "mixed" ? "banglish" : m.script, m.id);
  }
  const sys = (step: "clarify" | "summarize_own", side: string, language: "mixed" | "english" = "mixed") =>
    buildPrompt(step, { topic: "checkin", side, answers: [], reader: { language, tone: "friend" } } as never).system;
  assert.match(sys("clarify", "আমার মা এবার একা থাকবে।"), /in Bangla script/);
  assert.match(sys("clarify", "Ami tomar kotha bujhte parchi na."), /natural Banglish/);
  assert.match(sys("clarify", "I feel left out."), /simple, warm English/);
  assert.match(sys("clarify", "আমার মা এবার একা থাকবে।", "english"), /simple, warm English/, "a fixed setting wins");
  assert.match(sys("summarize_own", "আমার মা এবার একা থাকবে।"), /always write in simple, warm English/);
});

test("verbatim overlap check (§8.2): 8 words in a row", () => {
  const side = "Ami bolchi na je tomar family important na, but every Eid amra shudhu oikhane jai.";
  assert.equal(overlapsPrivate(["You both want a calm Eid."], [side]), false);
  assert.equal(overlapsPrivate(["He said: tomar family important na but every Eid amra shudhu"], [side]), true);
  assert.equal(overlapsPrivate(["tomar family important na but every Eid"], [side]), false, "7 words is fine");
  assert.equal(overlapsPrivate(["আমার মা এবার একা থাকবে, এটা নিয়ে আমি সত্যিই চিন্তিত।"], ["আমার মা এবার একা থাকবে এটা নিয়ে আমি সত্যিই"]), true);
});

test("local safety keyword screen (§9.3): Bangla, English, Banglish", () => {
  const cases: [string, string][] = [
    ["I don't want to live, I want to kill myself", "self_harm"],
    ["ami ar bachte chai na", "self_harm"],
    ["আমি মরে যেতে চাই", "self_harm"],
    ["he hits me when he is angry", "violence"],
    ["o amake mere felbo bole", "violence"],
    ["সে আমার গায়ে হাত তুলেছে", "violence"],
    ["she forced me to stay home", "abuse"],
    ["amake atke rakhe, kothao jete dey na", "abuse"],
    ["সে আমাকে ভয় দেখায়", "abuse"],
    ["Ami bolchi na je tomar family important na, but every Eid amra shudhu oikhane jai.", "none"],
    ["আমার মা এবার একা থাকবে, এটা নিয়ে আমি সত্যিই চিন্তিত।", "none"],
    ["We hit the market on Friday and it was a killer deal", "none"],
  ];
  for (const [text, flag] of cases) assert.equal(screenText(text), flag, text);
});
