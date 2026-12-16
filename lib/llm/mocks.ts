// Canned, schema-valid answers for LLM_MOCK=true (spec §9.2): no network call.
// Content is fictional (Rafi and Nusrat deciding where to spend Eid).
import type { Inputs } from "./prompts/index.ts";
import type { Output, Step } from "./schemas.ts";
import { screenText } from "../safety/keywords.ts";

export const MOCK_DELAY_MS = 600;

/** A light tidy of the author's own draft: their words, cleaner shape. */
function tidy(draft: string): string {
  const t = draft.trim().replace(/\s+/g, " ");
  const s = t.charAt(0).toUpperCase() + t.slice(1);
  return /[.!?।]$/.test(s) ? s : `${s}.`;
}

const MOCKS: { [S in Step]: (i: Inputs[S]) => Output<S> } = {
  put_into_words: (i) => ({ rewritten: tidy(i.draft) }),

  clarify: () => ({
    questions: [
      {
        text: "Is the hard part the travelling itself, or finding out about the plan at the last minute?",
        replies: ["The travelling", "The last minute", "Both"],
      },
    ],
  }),

  summarize_own: () => ({
    summary:
      "I want us to make our Eid plans together and early. When we always go to the same family, it feels decided without me, and I'd like a fair turn for both families. I'm not saying your family doesn't matter.",
    keyFeelings: ["Left out", "Worried"],
    keyNeeds: ["Decide together", "Know plans early"],
  }),

  rewrite_own: () => ({
    summary:
      "I want us to take turns between our families at Eid, and to know the plan early. It's not that I don't like your family; I just want us to decide it together.",
    keyFeelings: ["Left out"],
    keyNeeds: ["Take turns", "Know plans early"],
  }),

  shared_view: () => ({
    forA: {
      agree: ["You both want a calm Eid with family.", "You both want to decide earlier, not at the last minute."],
      differ: ["Which family to visit first this year."],
      misunderstandings: ["Worry about one parent may be heard as \"the other family matters less\". It may not mean that."],
    },
  }),

  entry_check: (i) => {
    const flag = screenText(i.text);
    return { heat: flag === "none" ? "low" : "high", flag, confidence: flag === "none" ? 0.6 : 0.9 };
  },
};

export function mockOutput<S extends Step>(step: S, input: Inputs[S]): Output<S> {
  return MOCKS[step](input);
}
