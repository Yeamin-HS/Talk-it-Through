// Output schemas for each LLM step (spec §9.5). Every response is validated
// with zod; the model also gets a JSON schema (structured output). No "@/"
// imports, so scripts and tests can load this with plain Node.
import { z } from "zod";

export const OUTPUT_LANGUAGES = ["mixed", "english", "bangla"] as const;
export type OutputLanguage = (typeof OUTPUT_LANGUAGES)[number];
export const TONES = ["friend", "advisor"] as const;
export type Tone = (typeof TONES)[number];

const text = (max: number) => z.string().trim().min(1).max(max);
const phrases = (n: number) => z.array(text(60)).max(n);

const OwnSummary = z.object({
  summary: text(1500),
  keyFeelings: phrases(4),
  keyNeeds: phrases(4),
});

const sentences = (n: number) => z.array(text(300)).max(n);
const Insights = z.object({
  agree: sentences(3),
  differ: sentences(3),
  misunderstandings: sentences(2),
});

const Option = z.object({ title: text(120), why: text(400), asksOfA: text(300), asksOfB: text(300) });
const Options = z.object({ options: z.array(Option).min(2).max(3) });
const Suggestion = z.object({ suggestion: text(600), reasoning: text(800), caveats: text(500) });
// Plan-together mode (screen 22): where both idea lists meet, in the AI's own words.
const Overlap = z.object({
  title: z.string().trim().max(40), // a short name for the plan, e.g. "Eid weekend"
  overlaps: z.array(text(120)).max(5),
  differences: z.array(z.object({ idea: text(120), from: z.enum(["A", "B"]) })).max(6),
  suggestedPlan: text(600),
});

const Question = z.object({ text: text(300), replies: z.array(text(40)).max(3) });

export const SCHEMAS = {
  put_into_words: z.object({ rewritten: text(4000) }),
  // "No questions needed" = an empty list (spec §9.2). Quick replies are the
  // tap-to-answer pills of screen 09.
  clarify: z.object({ questions: z.array(Question).max(3) }),
  // A follow-up round, only when both asked for more: 3, then 4 (QUESTION_ROUNDS in lib/session/machine.ts).
  clarify_more: z.object({ questions: z.array(Question).max(4) }),
  summarize_own: OwnSummary,
  rewrite_own: OwnSummary,
  // forB only when B's tone differs from A's (DR9). Always in English: both read it.
  shared_view: z.object({ forA: Insights, forB: Insights.optional() }),
  // 2–3 unranked ideas (DR3), per person like shared_view.
  options: z.object({ forA: Options, forB: Options.optional() }),
  // One suggestion, only when both asked (T2). Never a verdict.
  recommend: z.object({ forA: Suggestion, forB: Suggestion.optional() }),
  // The couple's own plan, tidied on request; meaning unchanged.
  plan_tidy: z.object({ tidied: text(2000) }),
  // Plan-together mode: both private idea lists → overlaps, differences, a starting plan (per person, DR8).
  plan_overlap: z.object({ forA: Overlap, forB: Overlap.optional() }),
  // Heat and safety in one call (spec §9.2), on every submitted entry (lib/session/ai.ts).
  entry_check: z.object({
    heat: z.enum(["low", "medium", "high"]),
    flag: z.enum(["none", "abuse", "self_harm", "violence"]),
    confidence: z.number().min(0).max(1),
  }),
} as const;

export type Step = keyof typeof SCHEMAS;
export const STEPS = Object.keys(SCHEMAS) as Step[];
export type Output<S extends Step> = z.infer<(typeof SCHEMAS)[S]>;
export type OwnSummaryOut = z.infer<typeof OwnSummary>;
export type InsightsOut = z.infer<typeof Insights>;
export type OptionOut = z.infer<typeof Option>;
export type SuggestionOut = z.infer<typeof Suggestion>;
export type OverlapOut = z.infer<typeof Overlap>;

// The JSON-schema keys sent to the model; others (minLength, maxLength, $schema…) are dropped (zod checks those).
const KEEP = new Set(["type", "properties", "required", "items", "enum", "minItems", "maxItems", "minimum", "maximum", "description", "anyOf"]);

function clean(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(clean);
  if (!node || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node)) {
    if (!KEEP.has(k)) continue;
    out[k] = k === "properties" ? Object.fromEntries(Object.entries(v as object).map(([p, s]) => [p, clean(s)])) : clean(v);
  }
  return out;
}

/** The JSON schema sent to the model for a step. */
export function jsonSchemaFor(step: Step): unknown {
  return clean(z.toJSONSchema(SCHEMAS[step], { io: "input", unrepresentable: "any" }));
}
