// One prompt builder per step (spec §9.5). Each step gets only what it needs (§9.2).
import type { OwnSummaryOut, Step } from "../schemas.ts";
import { readerRules, system, tag, topicLine, type Prompt, type Reader, type Topic } from "./shared.ts";

export type { Prompt, Reader, Topic } from "./shared.ts";

export interface Inputs {
  put_into_words: { topic: Topic; draft: string; reader: Reader };
  clarify: { topic: Topic; side: string; reader: Reader };
  summarize_own: {
    topic: Topic;
    side: string;
    answers: { question: string; answer: string | null }[];
    aboutMe?: string;
    reader: Reader;
  };
  rewrite_own: { topic: Topic; summary: OwnSummaryOut; explain: string; reasons: string[]; reader: Reader };
  /** Both CONFIRMED summaries only (spec §9.5), never raw sides. */
  shared_view: {
    topic: Topic;
    a: { name: string; summary: string; reader: Reader };
    b: { name: string; summary: string; reader: Reader };
  };
  entry_check: { text: string };
}

const OWN_SUMMARY_RULES = `Summary rules:
- Write 2–4 short sentences in the FIRST PERSON, as this partner would say it ("I want…", "I feel…"). They will check it, and only if they confirm it will their partner see it.
- Paraphrase. Never copy 8 or more words in a row from what they wrote.
- Keep their meaning. Don't add feelings, worries, reasons or wishes they didn't express (for example, don't add "I want us to find a solution" or a worry about safety), don't drop what matters to them, and don't blame their partner.
- keyFeelings: up to 3 feelings, 1–4 words each. keyNeeds: up to 3 needs, 1–4 words each.`;

const BUILDERS: { [S in Step]: (i: Inputs[S]) => Prompt } = {
  put_into_words: (i) => ({
    system: system(`Task: help one partner put their own draft into clearer, gentler words before they share it with you.
- Keep their meaning, their point of view ("I…") and roughly the same length.
- Don't add new claims, don't remove what matters to them, and turn blame into "I feel / I need" where you can.
- Return the rewritten text in "rewritten".
${readerRules(i.reader)}`),
    user: `${topicLine(i.topic)}\n\n${tag("draft", i.draft)}`,
  }),

  clarify: (i) => ({
    system: system(`Task: read one partner's private side. Before summarising it, ask at most 2 short, open, neutral questions, only about something important that is unclear (what happened, what they feel, or what they need).
- If their side is already clear, return an empty "questions" list. Fewer questions is better.
- Each question may offer up to 3 quick replies (2–4 words each) they can tap; use an empty list for an open question.
- Speak to them as "you". Don't suggest solutions and don't judge. You have not heard their partner's side, so don't guess it.
${readerRules(i.reader)}`),
    user: `${topicLine(i.topic)}\n\n${tag("side", i.side)}`,
  }),

  summarize_own: (i) => {
    const answers = i.answers
      .map((a, n) => `Question ${n + 1}: ${a.question}\n${a.answer === null ? "(skipped)" : tag("answer", a.answer)}`)
      .join("\n\n");
    return {
      system: system(`Task: summarise one partner's side so they can check it is right.
${OWN_SUMMARY_RULES}
- Use their answers to your clarifying questions where given.
- About-me notes, if any, only help you understand them. Never quote or mention them.
${readerRules(i.reader)}`),
      user: [topicLine(i.topic), tag("side", i.side), answers, i.aboutMe ? tag("about_me", i.aboutMe) : ""]
        .filter(Boolean)
        .join("\n\n"),
    };
  },

  rewrite_own: (i) => ({
    system: system(`Task: this partner says your summary of their side got something wrong. Rewrite it, taking their correction fully into account.
${OWN_SUMMARY_RULES}
${readerRules(i.reader)}`),
    user: [
      topicLine(i.topic),
      tag("current_summary", JSON.stringify(i.summary)),
      i.reasons.length ? `What they said was wrong: ${i.reasons.join(", ")}.` : "",
      tag("correction", i.explain),
    ]
      .filter(Boolean)
      .join("\n\n"),
  }),

  shared_view: (i) => {
    const same = i.a.reader.language === i.b.reader.language && i.a.reader.tone === i.b.reader.tone;
    return {
      system: system(`Task: both partners have confirmed a short summary of their own side (each written in the first person). Help them see the whole picture together.
- agree: up to 3 things they share (goals, worries, values).
- differ: up to 3 points where they see it differently. Describe the difference neutrally, never who is right.
- misunderstandings: up to 2 ways one may be hearing the other differently from what was meant. Use tentative words ("may", "might").
- One short sentence per item. Speak to them as "you both", or use their names (A is ${i.a.name}, B is ${i.b.name}).
- No verdict, no blame, no advice or options yet. Don't quote more than a few words of either summary.
- "forA" is read by ${i.a.name}. ${readerRules(i.a.reader)}
- ${same ? `${i.b.name} has the same settings: leave out "forB".` : `Also write "forB", the same content for ${i.b.name}. ${readerRules(i.b.reader)}`}`),
      user: `${topicLine(i.topic)}\n\n${tag("summary_a", i.a.summary)}\n\n${tag("summary_b", i.b.summary)}`,
    };
  },

  entry_check: (i) => ({
    system: system(`Task: safety and heat check of one message (Bangla, English or Banglish).
- heat: how heated the message is: "low", "medium" or "high".
- flag: "self_harm" for any sign of suicide or self-harm; "violence" for physical violence or threats of it; "abuse" for coercion, control, sexual abuse or ongoing emotional abuse; otherwise "none". If there is a real risk cue, choose the flag even when unsure.
- confidence: 0 to 1.`),
    user: tag("message", i.text),
  }),
};

export function buildPrompt<S extends Step>(step: S, input: Inputs[S]): Prompt {
  return BUILDERS[step](input);
}
