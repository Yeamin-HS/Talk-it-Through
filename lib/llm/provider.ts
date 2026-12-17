// callLLM(step, input): the only way the app talks to Gemini (spec §9.2).
// Server-only. No "@/" imports, so the fixture script and tests can load it.
//
//  - LLM_MOCK (default true): canned JSON after 600 ms, no network, no quota used.
//  - Routing: entry_check → GEMINI_CHECK_MODEL, transcribe → GEMINI_TRANSCRIBE_MODEL,
//    everything else → GEMINI_MODEL; then GEMINI_FALLBACK_MODEL.
//  - The transcribe model has its own quota (§9.1): LLM_TRANSCRIBE_DAILY_BUDGET / LLM_TRANSCRIBE_RPM.
//  - Daily budget per model (llmUsage): at LLM_DAILY_BUDGET, skip to the fallback.
//  - Pacing: at most LLM_RPM calls per minute per model (llmPace, shared by all instances).
//  - 429 / 5xx / network: retry after 2 s, 5 s, 10 s (or the error's retryDelay),
//    then the fallback model, then LlmUnavailable (the caller shows the break, §9.3).
//  - Logs step, model, latency, tokens, retries, fallback and raw error bodies.
//    Never prompt or response text.
import { ApiError, GoogleGenAI } from "@google/genai";
import { ObjectId } from "mongodb";
import { getDb } from "../db.ts";
import { logEvent, type EventCtx } from "../log/events.ts";
import { MOCK_DELAY_MS, mockOutput } from "./mocks.ts";
import { buildPrompt, type Inputs, type Prompt } from "./prompts/index.ts";
import { SCHEMAS, jsonSchemaFor, type Output, type Step } from "./schemas.ts";

export type { Inputs } from "./prompts/index.ts";

const RETRY_MS = [2_000, 5_000, 10_000];
const MAX_RETRY_DELAY_MS = 15_000; // a longer retryDelay → go to the fallback instead
const PACE_MAX_WAIT_MS = 45_000;
const ERROR_LOG_MAX = 2_000;

/** Reads an env value; tolerates an inline "# comment" and spaces. */
function env(key: string): string {
  return (process.env[key] ?? "").split("#")[0].trim();
}
const num = (key: string, dflt: number) => (Number.isFinite(Number(env(key))) && env(key) ? Number(env(key)) : dflt);

export const isMock = () => env("LLM_MOCK") !== "false";
const isTranscribeModel = (model: string) => !!model && model === env("GEMINI_TRANSCRIBE_MODEL") && model !== env("GEMINI_MODEL");
const dailyBudget = (model = "") => (isTranscribeModel(model) ? num("LLM_TRANSCRIBE_DAILY_BUDGET", 280) : num("LLM_DAILY_BUDGET", 18));
const perMinute = (model = "") => (isTranscribeModel(model) ? num("LLM_TRANSCRIBE_RPM", 20) : num("LLM_RPM", 4));

export function modelsFor(step: Step): string[] {
  const main =
    step === "entry_check"
      ? env("GEMINI_CHECK_MODEL") || env("GEMINI_MODEL")
      : step === "transcribe"
        ? env("GEMINI_TRANSCRIBE_MODEL") || env("GEMINI_MODEL")
        : env("GEMINI_MODEL");
  return [...new Set([main, env("GEMINI_FALLBACK_MODEL")].filter(Boolean))];
}

/** The model failed: HTTP status (0 = network, -1 = pacing timeout, -2 = invalid output). */
export class LlmHttpError extends Error {
  status: number;
  body: string;
  constructor(status: number, body: string) {
    super(`llm error ${status}`);
    this.status = status;
    this.body = body;
  }
}

/** Every model and retry failed. The session keeps its state (§9.3). */
export class LlmUnavailable extends Error {
  constructor(step: Step) {
    super(`assistant unavailable for ${step}`);
  }
}

// ---------- Transports ----------

export interface TransportRequest {
  step: Step;
  model: string;
  prompt: Prompt;
  input: unknown;
}
export type Transport = (req: TransportRequest) => Promise<{ text: string; tokensIn?: number; tokensOut?: number }>;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let client: GoogleGenAI | undefined;

const geminiTransport: Transport = async ({ step, model, prompt, input }) => {
  client ??= new GoogleGenAI({
    apiKey: env("GEMINI_API_KEY"),
    httpOptions: { timeout: 60_000, retryOptions: { attempts: 1 } }, // retries are ours (above)
  });
  try {
    // A voice note goes inline with the instruction; it is never stored (§8.6).
    const audio = step === "transcribe" ? (input as { audio: string; mimeType: string }) : null;
    const res = await client.models.generateContent({
      model,
      contents: audio
        ? [{ role: "user", parts: [{ inlineData: { mimeType: audio.mimeType, data: audio.audio } }, { text: prompt.user }] }]
        : prompt.user,
      config: {
        systemInstruction: prompt.system,
        responseMimeType: "application/json",
        responseJsonSchema: jsonSchemaFor(step),
      },
    });
    return {
      text: res.text ?? "",
      tokensIn: res.usageMetadata?.promptTokenCount,
      tokensOut: res.usageMetadata?.candidatesTokenCount,
    };
  } catch (err) {
    if (err instanceof ApiError) throw new LlmHttpError(err.status, err.message);
    throw new LlmHttpError(0, err instanceof Error ? err.message : "network error");
  }
};

/** Development only: a `devFlags` document { _id: "llm_fail", remaining, status?, retryDelay? }
 *  makes the next `remaining` mock calls fail like Gemini does, to test §9.3. */
async function simulatedFailure() {
  if (process.env.NODE_ENV === "production") return;
  const flags = (await getDb()).collection<{ _id: string; remaining: number; status?: number; retryDelay?: string }>("devFlags");
  const f = await flags.findOneAndUpdate({ _id: "llm_fail", remaining: { $gt: 0 } }, { $inc: { remaining: -1 } });
  if (!f) return;
  const status = f.status ?? 429;
  throw new LlmHttpError(
    status,
    JSON.stringify({
      error: {
        code: status,
        status: status === 429 ? "RESOURCE_EXHAUSTED" : "UNAVAILABLE",
        message: "Simulated error (development)",
        details: [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: f.retryDelay ?? "0.05s" }],
      },
    }),
  );
}

const mockTransport: Transport = async ({ step, input }) => {
  await sleep(MOCK_DELAY_MS);
  await simulatedFailure();
  return { text: JSON.stringify(mockOutput(step, input as never)) };
};

let testTransport: Transport | null = null;
/** Tests only: replace the network with a fake (budget and pacing still apply). */
export function setTransportForTests(t: Transport | null) {
  testTransport = t;
}

// ---------- Daily budget and pacing ----------

/** The quota day: days start at LLM_QUOTA_RESET_UTC (when Gemini's daily quota resets). */
export function quotaDay(now = Date.now()): string {
  const [h, m] = (env("LLM_QUOTA_RESET_UTC") || "00:00").split(":").map(Number);
  return new Date(now - ((h || 0) * 60 + (m || 0)) * 60_000).toISOString().slice(0, 10);
}

interface UsageDoc {
  _id: string; // "<day>|<model>"
  day: string;
  model: string;
  count: number;
}
const usage = async () => (await getDb()).collection<UsageDoc>("llmUsage");

export async function usedToday(model: string): Promise<number> {
  return (await (await usage()).findOne({ _id: `${quotaDay()}|${model}` }))?.count ?? 0;
}

/** When the next quota day starts (LLM_QUOTA_RESET_UTC). */
export function nextReset(now = Date.now()): Date {
  return new Date(Date.parse(`${quotaDay(now)}T${(env("LLM_QUOTA_RESET_UTC") || "00:00").padStart(5, "0")}:00Z`) + 24 * 3_600_000);
}

/** §9.3.5: both the main and the fallback model have used today's budget, so a new
 *  session can't start. Returns when the quota resets, or null if the assistant is
 *  available. In mock mode the assistant never rests, except for a development flag
 *  (a `devFlags` document { _id: "resting" }) used by the tests. */
export async function assistantResting(): Promise<Date | null> {
  if (isMock() && !testTransport) {
    if (process.env.NODE_ENV === "production") return null;
    const flag = await (await getDb()).collection<{ _id: string }>("devFlags").findOne({ _id: "resting" });
    return flag ? nextReset() : null;
  }
  const models = modelsFor("clarify");
  if (!models.length) return null;
  const used = await Promise.all(models.map(usedToday));
  return used.every((n, k) => n >= dailyBudget(models[k])) ? nextReset() : null;
}

async function countUse(model: string) {
  const day = quotaDay();
  await (await usage()).updateOne({ _id: `${day}|${model}` }, { $inc: { count: 1 }, $setOnInsert: { day, model } }, { upsert: true });
}

/** Reserves one of this minute's call slots for `model`. Returns 0, or how long to wait. */
async function reserveSlot(model: string): Promise<number> {
  const pace = (await getDb()).collection<{ _id: string; calls: { at: Date; id: ObjectId }[] }>("llmPace");
  const now = new Date();
  const id = new ObjectId();
  const recent = { $filter: { input: { $ifNull: ["$calls", []] }, cond: { $gt: ["$$this.at", new Date(now.getTime() - 60_000)] } } };
  await pace.updateOne(
    { _id: model },
    [
      { $set: { calls: recent } },
      {
        $set: {
          calls: {
            $cond: [{ $lt: [{ $size: "$calls" }, perMinute(model)] }, { $concatArrays: ["$calls", [{ $literal: { at: now, id } }]] }, "$calls"],
          },
        },
      },
    ],
    { upsert: true },
  );
  const doc = await pace.findOne({ _id: model });
  const calls = doc?.calls ?? [];
  if (calls.some((c) => String(c.id) === id.toHexString())) return 0;
  const oldest = Math.min(...calls.map((c) => c.at.getTime()));
  return Math.max(250, oldest + 60_000 - now.getTime());
}

async function pace(model: string) {
  const deadline = Date.now() + PACE_MAX_WAIT_MS;
  for (;;) {
    const wait = await reserveSlot(model);
    if (!wait) return;
    if (Date.now() + wait > deadline) throw new LlmHttpError(-1, "pacing: no slot within 45 s");
    await sleep(wait);
  }
}

/** Gemini puts "retryDelay": "37s" in RetryInfo; respect it (§9.2). */
function retryDelayOf(body: string): number | null {
  const m = body.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  return m ? Math.round(Number(m[1]) * 1000) : null;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// ---------- callLLM ----------

export async function callLLM<S extends Step>(step: S, input: Inputs[S], ctx: EventCtx = {}): Promise<Output<S>> {
  const mock = isMock() && !testTransport;
  const transport = testTransport ?? (mock ? mockTransport : geminiTransport);
  const prompt = buildPrompt(step, input);
  const models = modelsFor(step).length || !mock ? modelsFor(step) : ["mock"]; // mock: names only for the log
  const started = Date.now();
  let retries = 0;
  let lastError = "no model configured";
  const errors: string[] = []; // raw error bodies of failed attempts (never content), for the log

  for (const [mi, model] of models.entries()) {
    if (!mock && (await usedToday(model)) >= dailyBudget(model)) {
      await logEvent("llm_budget_skip", ctx, { step, model });
      lastError = "daily budget spent";
      continue;
    }
    if (mi > 0) await logEvent("llm_fallback", ctx, { step, model });

    for (let attempt = 0; ; attempt++) {
      try {
        if (!mock) {
          await pace(model);
          await countUse(model);
        }
        const t0 = Date.now();
        const res = await transport({ step, model, prompt, input });
        const parsed = SCHEMAS[step].safeParse(parseJson(res.text));
        if (!parsed.success) throw new LlmHttpError(-2, "invalid output (schema)");
        await logEvent("llm_call", ctx, {
          step, model, ok: true, mock, latencyMs: Date.now() - t0, totalMs: Date.now() - started,
          tokensIn: res.tokensIn ?? null, tokensOut: res.tokensOut ?? null, retries, fallback: mi > 0, errors,
        });
        return parsed.data as Output<S>;
      } catch (err) {
        const e = err instanceof LlmHttpError ? err : new LlmHttpError(0, err instanceof Error ? err.message : "error");
        lastError = `${e.status}: ${e.body}`.slice(0, ERROR_LOG_MAX);
        errors.push(`${model} ${lastError}`.slice(0, ERROR_LOG_MAX / 4));
        if (e.status === 429) await logEvent("llm_429", ctx, { step, model, error: lastError });
        // Invalid output gets one more try on the same model; 4xx other than 429 goes to the fallback.
        const retryable = e.status === 429 || e.status >= 500 || e.status === 0 || (e.status === -2 && attempt === 0);
        if (!retryable || attempt >= RETRY_MS.length) break;
        const delay = e.status === -2 ? 0 : (retryDelayOf(e.body) ?? RETRY_MS[attempt]);
        if (delay > MAX_RETRY_DELAY_MS) break;
        retries++;
        await sleep(delay);
      }
    }
  }

  await logEvent("llm_call", ctx, { step, models, ok: false, mock, totalMs: Date.now() - started, retries, error: lastError, errors });
  throw new LlmUnavailable(step);
}
