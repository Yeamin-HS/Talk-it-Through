import { z } from "zod";
import { LlmUnavailable, callLLM } from "@/lib/llm/provider";
import { kickAi } from "@/lib/session/ai";
import { ANSWER_MAX, EXPLAIN_REASONS, INPUT_MODES, PLAN_MAX, QUESTIONS_MAX, SAVE_CHOICES, SIDE_MAX, SUMMARY_MAX } from "@/lib/session/machine";
import { readPlan } from "@/lib/session/content";
import { loadSession, json } from "@/lib/session/route";
import {
  acceptSummary, agreePlan, answerQuestion, cancel, checkIn, choose, deleteForBoth, deleteForMe, editPlan, editSummary,
  explainSummary, finish, forget, heatDismiss, heatPause, leave, markFair, moreQuestions, pause, ready, refresh, reopenSummary,
  answerSurvey, setSaveChoice, somethingMissing, SURVEY_COMMENT_MAX, submitSide, wantOptions, wantSuggestion, type ActionResult, type CancelResult,
  type SessionDoc,
} from "@/lib/session/store";
import { buildView } from "@/lib/session/views";
import { logEvent } from "@/lib/log/events";
import type { UserDoc } from "@/lib/auth";

export const dynamic = "force-dynamic";

// POST /api/session/:id/action. The server decides what is allowed in each
// state (spec §0.6); the client only says what the user tapped.
//   waiting:  cancel (starter) | not_now (partner)
//   check_in: check_in { rating 1–5, cooldown? }
//   active:   pause | leave          paused: ready | leave
//   telling:  put_into_words { text } (own draft only; answers { rewritten }) | submit_side { text, inputMode? }
//             (plan-together mode: the same, for the idea list)
//   clarifying: answer { index, text | null (skip) } | more_questions { yes } (after my own; yes needs both, T2)
//   reviewing_own: accept | edit { text } | explain { text, reasons } | reopen
//   shared_review: fair | missing | want_options (both, T2; also while planning, until the options exist)
//   options_shown: want_suggestion (both, T2)
//   shared_review (both fair) / options / suggestion: write_plan | take_it_from_here (either, T3)
//   shared_review / options, plan-together mode (either, T3): use_suggested_plan | write_plan
//   planning: plan_edit { text, rev, base? } | plan_agree { rev } | plan_tidy { rev } | skip_plan
//   active, after a high-heat entry (writer only): heat_pause | heat_dismiss
//   wrap_up: save_choice { choice } | delete_me | delete_both | finish
//   closed and saved: delete_me | delete_both | forget
//   after Finish (wrap_up or closed): survey { answers[5] 1–5, comment? } | survey_skip
const text = (max: number) => z.string().trim().min(1).max(max);
const Body = z.discriminatedUnion("type", [
  z.object({ type: z.literal("cancel") }),
  z.object({ type: z.literal("not_now") }),
  z.object({ type: z.literal("check_in"), rating: z.number().int().min(1).max(5), cooldown: z.boolean().optional() }),
  z.object({ type: z.literal("pause") }),
  z.object({ type: z.literal("leave"), keep: z.boolean().optional() }), // keep: "Keep what you worked out"
  z.object({ type: z.literal("ready") }),
  z.object({ type: z.literal("put_into_words"), text: text(SIDE_MAX) }),
  z.object({ type: z.literal("submit_side"), text: text(SIDE_MAX), inputMode: z.enum(INPUT_MODES).optional() }),
  z.object({ type: z.literal("use_suggested_plan") }),
  z.object({ type: z.literal("answer"), index: z.number().int().min(0).max(QUESTIONS_MAX - 1), text: text(ANSWER_MAX).nullable() }),
  z.object({ type: z.literal("more_questions"), yes: z.boolean() }),
  z.object({ type: z.literal("accept") }),
  z.object({ type: z.literal("edit"), text: text(SUMMARY_MAX) }),
  z.object({ type: z.literal("explain"), text: text(ANSWER_MAX), reasons: z.array(z.enum(EXPLAIN_REASONS)).max(3) }),
  z.object({ type: z.literal("reopen") }),
  z.object({ type: z.literal("fair") }),
  z.object({ type: z.literal("missing") }),
  z.object({ type: z.literal("want_options") }),
  z.object({ type: z.literal("want_suggestion") }),
  z.object({ type: z.literal("write_plan") }),
  z.object({ type: z.literal("take_it_from_here") }),
  z.object({ type: z.literal("skip_plan") }),
  // `base`: the text this edit started from, so a stale edit can be merged with the partner's (lib/merge.ts).
  z.object({
    type: z.literal("plan_edit"),
    text: z.string().max(PLAN_MAX),
    rev: z.number().int().min(0),
    base: z.string().max(PLAN_MAX).optional(),
  }),
  z.object({ type: z.literal("plan_agree"), rev: z.number().int().min(0) }),
  z.object({ type: z.literal("plan_tidy"), rev: z.number().int().min(0) }),
  z.object({ type: z.literal("heat_pause") }),
  z.object({ type: z.literal("heat_dismiss") }),
  z.object({ type: z.literal("save_choice"), choice: z.enum(SAVE_CHOICES) }),
  z.object({ type: z.literal("delete_me") }),
  z.object({ type: z.literal("delete_both") }),
  z.object({ type: z.literal("finish") }),
  z.object({ type: z.literal("forget") }),
  z.object({
    type: z.literal("survey"),
    answers: z.array(z.number().int().min(1).max(5)).length(5),
    comment: z.string().trim().max(SURVEY_COMMENT_MAX).optional(),
  }),
  z.object({ type: z.literal("survey_skip") }),
]);
type Action = z.infer<typeof Body>;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadSession(params);
  if ("res" in r) return r.res;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid" }, 400);

  const { user } = r;
  const session = await refresh(r.session); // act on the current state
  const a = parsed.data;
  if (a.type === "put_into_words") return putIntoWords(session, user, a.text);
  if (a.type === "plan_tidy") return tidyPlan(session, user, a.rev);

  const result = await run(session, user, a);
  if (result.status !== "ok") return json({ error: "not_allowed" }, 409);
  kickAi(result.session); // e.g. both sides in → clarify; both confirmed → shared view
  return json(await buildView(result.session, user._id));
}

function run(s: SessionDoc, user: UserDoc, a: Exclude<Action, { type: "put_into_words" | "plan_tidy" }>): Promise<ActionResult | CancelResult> {
  const id = user._id;
  switch (a.type) {
    case "cancel":
    case "not_now":
      return cancel(s, id, a.type);
    case "check_in":
      return checkIn(s, id, a.rating, !!a.cooldown);
    case "pause":
      return pause(s, id);
    case "leave":
      return leave(s, id, !!a.keep);
    case "ready":
      return ready(s, id);
    case "submit_side":
      return submitSide(s, id, a.text, a.inputMode);
    case "use_suggested_plan":
      return choose(s, id, "suggested");
    case "answer":
      return answerQuestion(s, id, a.index, a.text);
    case "more_questions":
      return moreQuestions(s, id, a.yes);
    case "accept":
      return acceptSummary(s, id);
    case "edit":
      return editSummary(s, id, a.text);
    case "explain":
      return explainSummary(s, id, a.text, a.reasons);
    case "reopen":
      return reopenSummary(s, id);
    case "fair":
      return markFair(s, id);
    case "missing":
      return somethingMissing(s, id);
    case "want_options":
      return wantOptions(s, id);
    case "want_suggestion":
      return wantSuggestion(s, id);
    case "write_plan":
      return choose(s, id, "plan");
    case "take_it_from_here":
      return choose(s, id, "done");
    case "skip_plan":
      return choose(s, id, "skip_plan");
    case "plan_edit":
      return editPlan(s, id, a.rev, a.text, false, a.base);
    case "plan_agree":
      return agreePlan(s, id, a.rev);
    case "heat_pause":
      return heatPause(s, id);
    case "heat_dismiss":
      return heatDismiss(s, id);
    case "save_choice":
      return setSaveChoice(s, id, a.choice);
    case "delete_me":
      return deleteForMe(s, id);
    case "delete_both":
      return deleteForBoth(s, id);
    case "finish":
      return finish(s, id);
    case "forget":
      return forget(s, id);
    case "survey":
      return answerSurvey(s, id, a.answers, a.comment || undefined);
    case "survey_skip":
      return answerSurvey(s, id, null);
  }
}

/** "Tidy the wording" (spec §7.3 planning): the AI only tidies, on request. Saved as an
 *  edit by the partner who asked, only if nobody changed the plan meanwhile (409). */
async function tidyPlan(s: SessionDoc, user: UserDoc, rev: number) {
  const plan = s.state === "planning" ? await readPlan(s._id) : null;
  if (!plan || plan.rev !== rev || !plan.text.trim()) return json({ error: "not_allowed" }, 409);
  try {
    const reader = { language: user.settings?.outputLanguage ?? "mixed", tone: user.settings?.tone ?? "friend" };
    const out = await callLLM("plan_tidy", { topic: s.topicType, plan: plan.text, reader }, { sessionId: s._id, coupleId: s.coupleId, role: user.role });
    const result = await editPlan(await refresh(s), user._id, rev, out.tidied.slice(0, PLAN_MAX), true);
    if (result.status !== "ok") return json({ error: "not_allowed" }, 409);
    return json(await buildView(result.session, user._id));
  } catch (err) {
    if (err instanceof LlmUnavailable) return json({ error: "assistant_break" }, 503);
    throw err;
  }
}

/** "Help me put this into words" (spec §7.3 telling): rewrites only the writer's own
 *  draft, which is not stored. 503 = the assistant needs a short break. */
async function putIntoWords(s: SessionDoc, user: UserDoc, draft: string) {
  const me = s.participants.find((p) => p.userId.equals(user._id));
  if (s.state !== "telling" || !me || me.submittedAt) return json({ error: "not_allowed" }, 409);
  try {
    const reader = { language: user.settings?.outputLanguage ?? "mixed", tone: user.settings?.tone ?? "friend" };
    const ctx = { sessionId: s._id, coupleId: s.coupleId, role: user.role };
    const out = await callLLM("put_into_words", { topic: s.topicType, draft, reader }, ctx);
    await logEvent("put_into_words", ctx); // used, never the text
    return json({ rewritten: out.rewritten });
  } catch (err) {
    if (err instanceof LlmUnavailable) return json({ error: "assistant_break" }, 503);
    throw err;
  }
}
