import { z } from "zod";
import { LlmUnavailable, callLLM } from "@/lib/llm/provider";
import { kickAi } from "@/lib/session/ai";
import { ANSWER_MAX, EXPLAIN_REASONS, SIDE_MAX, SUMMARY_MAX } from "@/lib/session/machine";
import { loadSession, json } from "@/lib/session/route";
import {
  acceptSummary, answerQuestion, cancel, checkIn, editSummary, explainSummary, leave, markFair, pause, ready,
  refresh, reopenSummary, somethingMissing, submitSide, type ActionResult, type CancelResult, type SessionDoc,
} from "@/lib/session/store";
import { buildView } from "@/lib/session/views";
import type { UserDoc } from "@/lib/auth";

export const dynamic = "force-dynamic";

// POST /api/session/:id/action. The server decides what is allowed in each
// state (spec §0.6); the client only says what the user tapped.
//   waiting:  cancel (starter) | not_now (partner)
//   check_in: check_in { rating 1–5, cooldown? }
//   active:   pause | leave          paused: ready | leave
//   telling:  put_into_words { text } (own draft only; answers { rewritten }) | submit_side { text }
//   clarifying: answer { index, text | null (skip) }
//   reviewing_own: accept | edit { text } | explain { text, reasons } | reopen
//   shared_review: fair | missing
const text = (max: number) => z.string().trim().min(1).max(max);
const Body = z.discriminatedUnion("type", [
  z.object({ type: z.literal("cancel") }),
  z.object({ type: z.literal("not_now") }),
  z.object({ type: z.literal("check_in"), rating: z.number().int().min(1).max(5), cooldown: z.boolean().optional() }),
  z.object({ type: z.literal("pause") }),
  z.object({ type: z.literal("leave") }),
  z.object({ type: z.literal("ready") }),
  z.object({ type: z.literal("put_into_words"), text: text(SIDE_MAX) }),
  z.object({ type: z.literal("submit_side"), text: text(SIDE_MAX) }),
  z.object({ type: z.literal("answer"), index: z.number().int().min(0).max(1), text: text(ANSWER_MAX).nullable() }),
  z.object({ type: z.literal("accept") }),
  z.object({ type: z.literal("edit"), text: text(SUMMARY_MAX) }),
  z.object({ type: z.literal("explain"), text: text(ANSWER_MAX), reasons: z.array(z.enum(EXPLAIN_REASONS)).max(3) }),
  z.object({ type: z.literal("reopen") }),
  z.object({ type: z.literal("fair") }),
  z.object({ type: z.literal("missing") }),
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

  const result = await run(session, user, a);
  if (result.status !== "ok") return json({ error: "not_allowed" }, 409);
  kickAi(result.session); // e.g. both sides in → clarify; both confirmed → shared view
  return json(await buildView(result.session, user._id));
}

function run(s: SessionDoc, user: UserDoc, a: Exclude<Action, { type: "put_into_words" }>): Promise<ActionResult | CancelResult> {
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
      return leave(s, id);
    case "ready":
      return ready(s, id);
    case "submit_side":
      return submitSide(s, id, a.text);
    case "answer":
      return answerQuestion(s, id, a.index, a.text);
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
  }
}

/** "Help me put this into words" (spec §7.3 telling): rewrites only the writer's own
 *  draft, which is not stored. 503 = the assistant needs a short break. */
async function putIntoWords(s: SessionDoc, user: UserDoc, draft: string) {
  const me = s.participants.find((p) => p.userId.equals(user._id));
  if (s.state !== "telling" || !me || me.submittedAt) return json({ error: "not_allowed" }, 409);
  try {
    const reader = { language: user.settings?.outputLanguage ?? "mixed", tone: user.settings?.tone ?? "friend" };
    const out = await callLLM("put_into_words", { topic: s.topicType, draft, reader }, { sessionId: s._id, coupleId: s.coupleId, role: user.role });
    return json({ rewritten: out.rewritten });
  } catch (err) {
    if (err instanceof LlmUnavailable) return json({ error: "assistant_break" }, 503);
    throw err;
  }
}
