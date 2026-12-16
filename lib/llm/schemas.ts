// Output schemas for each LLM step (spec §9.5). Every response is validated
// with zod; Gemini also gets a JSON schema (structured output). No "@/"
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

export const SCHEMAS = {
  put_into_words: z.object({ rewritten: text(4000) }),
  // "No questions needed" = an empty list (spec §9.2). Quick replies are the
  // tap-to-answer pills of screen 09.
  clarify: z.object({
    questions: z.array(z.object({ text: text(300), replies: z.array(text(40)).max(3) })).max(2),
  }),
  summarize_own: OwnSummary,
  rewrite_own: OwnSummary,
  // forB only when B's language or tone differs from A's (DR8: output language per person).
  shared_view: z.object({ forA: Insights, forB: Insights.optional() }),
  // Heat and safety in one call (spec §9.2). Wired into the flow in M8.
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

// Keys Gemini's responseJsonSchema accepts; others (minLength, maxLength, $schema…) are dropped.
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

/** The JSON schema sent to Gemini for a step. */
export function jsonSchemaFor(step: Step): unknown {
  return clean(z.toJSONSchema(SCHEMAS[step], { io: "input", unrepresentable: "any" }));
}
