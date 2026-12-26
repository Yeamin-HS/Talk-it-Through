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
      { text: "How did you feel when you heard about the plan?", replies: ["Left out", "Worried", "Tired"] },
      { text: "What matters most to you about Eid this year?", replies: [] },
    ],
  }),

  // The last round has 4 (QUESTION_ROUNDS).
  clarify_more: (i) => ({
    questions: i.count === 4 ? [
      { text: "When did the two of you last plan something in a way that felt good?", replies: [] },
      { text: "What worries you most if nothing changes?", replies: ["More arguments", "Growing apart"] },
      { text: "What could you do yourself that might make this easier?", replies: [] },
      { text: "Is there anything important I haven't asked about?", replies: [] },
    ] : [
      { text: "When a plan is made without you, what do you wish had happened instead?", replies: ["A quick call", "Deciding together"] },
      { text: "What would a good Eid look like for you this year?", replies: [] },
      { text: "Is there something you would like them to understand about how this feels?", replies: [] },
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

  options: () => ({
    forA: {
      options: [
        {
          title: "Split Eid between both families",
          why: "Each family gets time on Eid itself.",
          asksOfA: "Agree on travel times early.",
          asksOfB: "Spend day 2 with the other family.",
        },
        {
          title: "Take turns, starting with the parent who is alone",
          why: "Responds to this year's worry and makes the turn clear for next year.",
          asksOfA: "Accept this year's order.",
          asksOfB: "Commit to the other family first next Eid.",
        },
        {
          title: "Agree a date to decide by",
          why: "Addresses the last-minute feeling you both described.",
          asksOfA: "Share your plans by the date.",
          asksOfB: "Share your plans by the date too.",
        },
      ],
    },
  }),

  recommend: () => ({
    forA: {
      suggestion: "Try taking turns this year, and agree a date to decide next Eid's plan.",
      reasoning: "It answers this year's worry about a parent being alone, and the date answers the last-minute feeling you both mentioned.",
      caveats: "If travel on Eid day is hard, splitting the days may suit you better.",
    },
  }),

  plan_tidy: (i) => ({ tidied: tidy(i.plan) }),

  plan_overlap: () => ({
    forA: {
      title: "Eid weekend",
      overlaps: ["Visit Amma on day 1", "A quiet dinner, just the two of you"],
      differences: [
        { idea: "Cousins' get-together", from: "A" },
        { idea: "A rest day at home", from: "B" },
      ],
      suggestedPlan: "Day 1 with Amma, day 2 dinner just the two of you, day 3 open for cousins or rest.",
    },
  }),

  // Safety from the keyword screen; "high" heat for shouting (!!! or three words in capitals).
  entry_check: (i) => {
    const flag = screenText(i.text);
    const shouting = /!{3,}/.test(i.text) || /\b[A-Z]{2,}\s+[A-Z]{2,}\s+[A-Z]{2,}\b/.test(i.text);
    return { heat: flag !== "none" || shouting ? "high" : "low", flag, confidence: flag === "none" ? 0.6 : 0.9 };
  },
};

export function mockOutput<S extends Step>(step: S, input: Inputs[S]): Output<S> {
  return MOCKS[step](input);
}
