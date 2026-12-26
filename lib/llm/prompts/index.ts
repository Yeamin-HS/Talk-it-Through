// One prompt builder per step (spec §9.5). Each step gets only what it needs (§9.2).
import type { InsightsOut, OptionOut, OwnSummaryOut, Step } from "../schemas.ts";
import { replyRules, sharedRules, system, tag, topicLine, type Prompt, type Reader, type Topic } from "./shared.ts";

export type { Prompt, Reader, Topic } from "./shared.ts";

/** A clarifying question and the partner's own answer (null = skipped). */
export type Answered = { question: string; answer: string | null };

export interface Inputs {
  put_into_words: { topic: Topic; draft: string; reader: Reader };
  clarify: { topic: Topic; side: string; reader: Reader };
  /** A follow-up round of `count` questions: the same side again, with every earlier question and answer. */
  clarify_more: { topic: Topic; side: string; answers: Answered[]; count: number; reader: Reader };
  summarize_own: {
    topic: Topic;
    side: string;
    answers: Answered[];
    aboutMe?: string;
    reader: Reader;
  };
  rewrite_own: { topic: Topic; summary: OwnSummaryOut; explain: string; reasons: string[]; reader: Reader };
  /** Both CONFIRMED summaries only (spec §9.5), never raw sides. */
  shared_view: {
    topic: Topic;
    a: { name: string; summary: string; reader: Reader };
    b: { name: string; summary: string; reader: Reader };
    memory?: string;
  };
  /** The shared view only (spec §9.5): both confirmed summaries + the insights. */
  options: SharedInput;
  recommend: SharedInput & { options: OptionOut[] };
  plan_tidy: { topic: Topic; plan: string; reader: Reader };
  /** Both private idea lists (plan-together mode). The output is shown to both, in the AI's own words. */
  plan_overlap: {
    topic: Topic;
    a: { name: string; ideas: string; reader: Reader };
    b: { name: string; ideas: string; reader: Reader };
    memory?: string;
  };
  entry_check: { text: string };
}

export type SharedInput = {
  topic: Topic;
  a: { name: string; summary: string; reader: Reader };
  b: { name: string; summary: string; reader: Reader };
  insights: InsightsOut;
  /** Plan-together mode instead of summaries and insights: where both idea lists meet (already shown to both). */
  ideas?: { both: string[]; onlyA: string[]; onlyB: string[]; startingPoint: string };
  /** An earlier session BOTH chose to remember (T5, G12): its confirmed summaries and plan. */
  memory?: string;
};

/** T5 / G12: an earlier session both partners chose to remember. Background only. */
function memoryRule(memory?: string): string {
  return memory
    ? `\n- <remembered> is an earlier session that both partners chose to remember. Use it only as background (for example an earlier plan, or a pattern). Today's summaries come first. Don't quote it, and don't mention it unless it really helps.`
    : "";
}
function memoryTag(memory?: string): string {
  return memory ? `\n\n${tag("remembered", memory)}` : "";
}

/** "forA is read by A… include forB only if B's tone differs" (DR9). */
function perPerson(i: SharedInput, what: string): string {
  const same = i.a.reader.tone === i.b.reader.tone;
  return `- "forA" is read by ${i.a.name}. ${sharedRules(i.a.reader.tone)}
- ${same ? `${i.b.name} has the same tone: leave out "forB".` : `Also write "forB", the same ${what} for ${i.b.name}. ${sharedRules(i.b.reader.tone)}`}`;
}

function sharedPicture(i: SharedInput): string {
  const list = (title: string, items: string[]) => `${title}:\n${items.map((x) => `- ${x}`).join("\n") || "- (none)"}`;
  if (i.ideas) {
    return [
      topicLine(i.topic),
      list("Ideas they both listed", i.ideas.both),
      list(`Ideas only ${i.a.name} listed`, i.ideas.onlyA),
      list(`Ideas only ${i.b.name} listed`, i.ideas.onlyB),
      `A starting point they already saw: ${i.ideas.startingPoint}`,
      ...(i.memory ? [tag("remembered", i.memory)] : []),
    ].join("\n\n");
  }
  return [
    topicLine(i.topic),
    tag("summary_a", i.a.summary),
    tag("summary_b", i.b.summary),
    list("Where they agree", i.insights.agree),
    list("Where they differ", i.insights.differ),
    list("Possible misunderstandings", i.insights.misunderstandings),
    ...(i.memory ? [tag("remembered", i.memory)] : []),
  ].join("\n\n");
}

/** What "options" means for each kind of conversation. */
const OPTION_KIND: Record<Topic, string> = {
  disagreement: "ways to handle the disagreement that respect what each of them needs",
  decision: "different choices, or ways to reach the decision, that respect what each of them needs",
  plan: "different ways the plan could look. Each is a complete, realistic version that uses ideas from both of them, and is different from the starting point they already saw",
  checkin: "small, everyday things they could try, to keep what is going well and to ease anything that is hard. If all is well, keep them light",
};

const NO_VERDICT = `- Never say or hint who is right, never blame, never rank one partner's needs above the other's.
- Be practical and culturally aware (family duties, religion, travel, money in Bangladesh), without moralising.
- Don't quote more than a few words of either summary.`;

const QUESTION_RULES = `- Each question may offer up to 3 quick replies (2–4 words each) they can tap; use an empty list for an open question.
- Speak to them as "you". Don't suggest solutions and don't judge. You have not heard their partner's side, so don't guess it.`;

const answeredText = (list: Answered[]) =>
  list
    .map((a, n) => `Question ${n + 1}: ${a.question}\n${a.answer === null ? "(skipped)" : tag("answer", a.answer)}`)
    .join("\n\n");

/** What they wrote last decides the language of the next questions: their answers, if long enough to tell. */
function latestWords(i: Inputs["clarify_more"]): string {
  const answers = i.answers.map((a) => a.answer ?? "").join(" ").trim();
  return answers.split(/\s+/).length >= 4 ? answers : i.side;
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
${replyRules(i.reader, i.draft)}`),
    user: `${topicLine(i.topic)}\n\n${tag("draft", i.draft)}`,
  }),

  clarify: (i) => ({
    system: system(`Task: read one partner's private side. Before summarising it, ask 3 short, open, neutral questions about what would help you understand them best (what happened, what they feel, or what they need).
- Don't ask what they already told you. Each question should be about something different. Ask fewer than 3 only if there is really nothing useful left to ask (then return a shorter or empty "questions" list).
${QUESTION_RULES}
${replyRules(i.reader, i.side)}`),
    user: `${topicLine(i.topic)}\n\n${tag("side", i.side)}`,
  }),

  clarify_more: (i) => ({
    system: system(`Task: you read one partner's private side and asked them some questions. The couple then asked for more questions before you summarise. Ask ${i.count} new short, open, neutral questions that go deeper into what this partner said.
- Build on their side AND their earlier answers: follow up on something they actually mentioned (a feeling, a need, an event, what they hope for). Stay on this topic.
- Never repeat or rephrase an earlier question, and don't ask what they already told you. If they skipped a question, don't press them on it.
- Each question should be about something different. Ask fewer than ${i.count} only if there is really nothing useful left to ask.
${QUESTION_RULES}
${replyRules(i.reader, latestWords(i))}`),
    user: [topicLine(i.topic), tag("side", i.side), answeredText(i.answers)].filter(Boolean).join("\n\n"),
  }),

  summarize_own: (i) => {
    const answers = answeredText(i.answers);
    return {
      system: system(`Task: summarise one partner's side so they can check it is right.
${OWN_SUMMARY_RULES}
- Use their answers to your clarifying questions where given.
- About-me notes, if any, only help you understand them. Never quote or mention them.
${sharedRules(i.reader.tone)}`),
      user: [topicLine(i.topic), tag("side", i.side), answers, i.aboutMe ? tag("about_me", i.aboutMe) : ""]
        .filter(Boolean)
        .join("\n\n"),
    };
  },

  rewrite_own: (i) => ({
    system: system(`Task: this partner says your summary of their side got something wrong. Rewrite it, taking their correction fully into account.
${OWN_SUMMARY_RULES}
${sharedRules(i.reader.tone)}`),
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
    const same = i.a.reader.tone === i.b.reader.tone;
    return {
      system: system(`Task: both partners have confirmed a short summary of their own side (each written in the first person). Help them see the whole picture together.
- agree: up to 3 things they share (goals, worries, values).
- differ: up to 3 points where they see it differently. Describe the difference neutrally, never who is right.
- misunderstandings: up to 2 ways one may be hearing the other differently from what was meant. Use tentative words ("may", "might").
- One short sentence per item. Speak to them as "you both", or use their names (A is ${i.a.name}, B is ${i.b.name}).
- No verdict, no blame, no advice or options yet. Don't quote more than a few words of either summary.
- "forA" is read by ${i.a.name}. ${sharedRules(i.a.reader.tone)}
- ${same ? `${i.b.name} has the same tone: leave out "forB".` : `Also write "forB", the same content for ${i.b.name}. ${sharedRules(i.b.reader.tone)}`}${memoryRule(i.memory)}`),
      user: `${topicLine(i.topic)}\n\n${tag("summary_a", i.a.summary)}\n\n${tag("summary_b", i.b.summary)}${memoryTag(i.memory)}`,
    };
  },

  options: (i) => ({
    system: system(`Task: both partners have seen the picture below and BOTH asked for ideas. Offer 2 or 3 different, concrete options they could try.
- For this couple, options are ${OPTION_KIND[i.topic]}.
- Each option: a short "title", "why" it might help (one sentence, about both of them), "asksOfA": what it asks of ${i.a.name}, "asksOfB": what it asks of ${i.b.name}. Each option should ask something real of both.
- The options are unranked: no "best", no order of preference, no recommendation.
${NO_VERDICT}
- Use the names (A is ${i.a.name}, B is ${i.b.name}).
${perPerson(i, "options")}${memoryRule(i.memory)}`),
    user: sharedPicture(i),
  }),

  recommend: (i) => ({
    system: system(`Task: the couple saw these options and BOTH asked you to suggest one. Suggest the one option (or a small blend of them) that seems most likely to help them both.
- "suggestion": what you suggest, in one or two sentences. "reasoning": why, tied to what they BOTH said they need. "caveats": what to watch out for, or when another option might suit them better.
- This is a suggestion, not a verdict: they can ignore it. It is never about who is right.
${NO_VERDICT}
${perPerson(i, "suggestion")}${memoryRule(i.memory)}`),
    user: `${sharedPicture(i)}\n\nThe options they saw:\n${i.options
      .map((o, n) => `${n + 1}. ${o.title}: ${o.why} (asks of ${i.a.name}: ${o.asksOfA}; asks of ${i.b.name}: ${o.asksOfB})`)
      .join("\n")}`,
  }),

  plan_tidy: (i) => ({
    system: system(`Task: the couple wrote this plan together and asked you to tidy the wording.
- Keep every point and its meaning. Don't add steps, promises, dates or advice. Don't drop anything.
- Make it clear and short. A numbered list is fine if it has several steps.
- Keep the language and script the plan is written in (Bangla, English or Banglish).`),
    user: `${topicLine(i.topic)}\n\n${tag("plan", i.plan)}`,
  }),

  plan_overlap: (i) => {
    const same = i.a.reader.tone === i.b.reader.tone;
    return {
      system: system(`Task: each partner privately listed ideas for something they are planning together. Show them where their ideas meet.
- title: a short name for what they are planning (2–4 words, e.g. "Eid weekend"), or "" if unclear.
- overlaps: up to 5 ideas that BOTH listed (the same or clearly similar), each a short phrase.
- differences: up to 6 ideas that only ONE listed, each a short phrase, with "from": "A" (${i.a.name}) or "B" (${i.b.name}).
- suggestedPlan: a simple starting point (1–3 short sentences) built on the overlaps, with something from each list where it fits. They will change it.
- Use your own short words. Never copy more than a few words from a list, and never quote a list whole.
- Don't judge or rank anyone's ideas, and don't favour either list.
- "forA" is read by ${i.a.name}. ${sharedRules(i.a.reader.tone)}
- ${same ? `${i.b.name} has the same tone: leave out "forB".` : `Also write "forB", the same content for ${i.b.name}. ${sharedRules(i.b.reader.tone)}`}${memoryRule(i.memory)}`),
      user: `${topicLine(i.topic)}\n\n${tag("ideas_a", i.a.ideas)}\n\n${tag("ideas_b", i.b.ideas)}${memoryTag(i.memory)}`,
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
