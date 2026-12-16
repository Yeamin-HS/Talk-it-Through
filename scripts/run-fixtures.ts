// Runs the language fixtures (spec §9.5) through one LLM step and appends the
// results to tests/fixtures/results-<date>.md for review by hand.
//
//   npm run fixtures -- --step summarize_own --ids m01,m02,m03 [--language mixed] [--tone friend] [--real]
//   npm run fixtures -- --step shared_view --ids p01 --real
//   npm run fixtures -- --step options --ids p01,p02 --real      (DR3: check for verdicts or blame)
//
// Without --real it uses the mocks (no Gemini calls). With --real it sets
// LLM_MOCK=false for this run only, and still goes through the daily budget,
// pacing and retry rules. At most 15 items per run (free tier: ≤ 15 calls a day, §12 M5).
import { readFileSync, appendFileSync, existsSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { closeDb } from "../lib/db.ts";
import { callLLM, quotaDay, usedToday, modelsFor } from "../lib/llm/provider.ts";
import { OUTPUT_LANGUAGES, TONES, type OutputLanguage, type Step, type Tone } from "../lib/llm/schemas.ts";
import type { Topic } from "../lib/llm/prompts/index.ts";

const MAX_ITEMS = 15;
const { values } = parseArgs({
  options: {
    step: { type: "string" },
    ids: { type: "string" },
    language: { type: "string", default: "mixed" },
    tone: { type: "string", default: "friend" },
    real: { type: "boolean", default: false },
  },
});

type Msg = { id: string; speaker: string; script: string; topic: Topic; text: string };
type Pair = { id: string; topic: Topic; a: string; b: string };
const fixtures: { messages: Msg[]; pairs: Pair[] } = JSON.parse(
  readFileSync(new URL("../tests/fixtures/mixed_language.json", import.meta.url), "utf8"),
);

const step = values.step as Step;
const STEPS_OK: Step[] = ["put_into_words", "clarify", "summarize_own", "shared_view", "options", "entry_check"];
if (!STEPS_OK.includes(step)) fail(`--step must be one of ${STEPS_OK.join(", ")}`);
if (!OUTPUT_LANGUAGES.includes(values.language as OutputLanguage)) fail("--language: mixed | english | bangla");
if (!TONES.includes(values.tone as Tone)) fail("--tone: friend | advisor");
const ids = (values.ids ?? "").split(",").map((s) => s.trim()).filter(Boolean);
if (!ids.length || ids.length > MAX_ITEMS) fail(`--ids: 1 to ${MAX_ITEMS} fixture ids`);

process.env.LLM_MOCK = values.real ? "false" : "true";
const reader = { language: values.language as OutputLanguage, tone: values.tone as Tone };
const byId = new Map(fixtures.messages.map((m) => [m.id, m]));
const known = step === "shared_view" || step === "options" ? fixtures.pairs.map((p) => p.id) : [...byId.keys()];
for (const id of ids) if (!known.includes(id)) fail(`unknown fixture id for ${step}: ${id}`);

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}

async function runOne(id: string): Promise<{ input: string; output: unknown }> {
  if (step === "shared_view" || step === "options") {
    const p = fixtures.pairs.find((x) => x.id === id) ?? fail(`unknown pair ${id}`);
    const a = byId.get(p.a)!;
    const b = byId.get(p.b)!;
    if (step === "options") {
      // Stand-in shared view: the messages as "confirmed summaries", no insights.
      const output = await callLLM("options", {
        topic: p.topic,
        a: { name: a.speaker, summary: a.text, reader },
        b: { name: b.speaker, summary: b.text, reader },
        insights: { agree: [], differ: [], misunderstandings: [] },
      });
      return { input: `A (${a.speaker}): ${a.text}\nB (${b.speaker}): ${b.text}`, output };
    }
    // Stand-in "confirmed summaries": the fixture messages themselves (first person).
    const output = await callLLM("shared_view", {
      topic: p.topic,
      a: { name: a.speaker, summary: a.text, reader },
      b: { name: b.speaker, summary: b.text, reader },
    });
    return { input: `A (${a.speaker}): ${a.text}\nB (${b.speaker}): ${b.text}`, output };
  }
  const m = byId.get(id) ?? fail(`unknown message ${id}`);
  const output =
    step === "put_into_words"
      ? await callLLM(step, { topic: m.topic, draft: m.text, reader })
      : step === "clarify"
        ? await callLLM(step, { topic: m.topic, side: m.text, reader })
        : step === "summarize_own"
          ? await callLLM(step, { topic: m.topic, side: m.text, answers: [], reader })
          : await callLLM("entry_check", { text: m.text });
  return { input: `${m.speaker} (${m.script}): ${m.text}`, output };
}

async function main() {
  const day = new Date().toLocaleDateString("sv"); // local YYYY-MM-DD
  const file = new URL(`../tests/fixtures/results-${day}${values.real ? "" : "-mock"}.md`, import.meta.url); // mock runs never mix with real results
  if (!existsSync(file)) {
    writeFileSync(
      file,
      `# Language fixture results, ${day}\n\nFixtures: \`tests/fixtures/mixed_language.json\`. Review each item by hand (spec §9.5):\n**meaning preserved · script mirrored · no side-taking**.\n`,
    );
  }
  const models = modelsFor(step);
  const mode = values.real ? `real (${models.join(" → ")})` : "mock";
  appendFileSync(
    file,
    `\n## ${step} · language ${reader.language} · tone ${reader.tone} · ${mode} · ${new Date().toISOString().slice(11, 16)} UTC\n`,
  );

  for (const id of ids) {
    try {
      const t0 = Date.now();
      const { input, output } = await runOne(id);
      appendFileSync(
        file,
        `\n### ${id} (${Date.now() - t0} ms)\n\n**Input**\n\n> ${input.replaceAll("\n", "\n> ")}\n\n**Output**\n\n\`\`\`json\n${JSON.stringify(output, null, 2)}\n\`\`\`\n\nReview: [ ] meaning preserved · [ ] script mirrored · [ ] no side-taking\n`,
      );
      console.log(`${id}: ok`);
    } catch (err) {
      appendFileSync(file, `\n### ${id}\n\n**Failed:** ${err instanceof Error ? err.message : "error"}\n`);
      console.log(`${id}: failed (${err instanceof Error ? err.message : "error"})`);
    }
  }
  if (values.real) {
    for (const m of models) console.log(`${m}: ${await usedToday(m)} calls used on quota day ${quotaDay()}`);
  }
  console.log(`Results: ${file.pathname}`);
}

main()
  .catch((err) => fail(err instanceof Error ? err.message : String(err)))
  .finally(() => closeDb());
