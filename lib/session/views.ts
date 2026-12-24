// Per-user session views (spec §7.4, §8.1). /state and the pages send these,
// never raw documents. Fields are picked one by one; nothing is spread.
import type { ObjectId } from "mongodb";
import { getCollection } from "@/lib/db";
import type { Role, UserDoc } from "@/lib/auth";
import { isOnline, isPresent } from "@/lib/presence";
import {
  AWAY_NOTICE_MS, bothWantMore, isActive, stepOf, type CancelReason, type PauseKind, type SaveChoice, type SessionState, type TopicType,
} from "./machine";
import { canKeepOnLeave, rememberedSession, type SessionDoc } from "./store";
import { aiStatus, type AiStatus } from "./ai";
import { myQuestions, mySummary, readIdeaOverlap, readOptions, readPlan, readSharedView, type Question } from "./content";
import { bothRememberPast } from "@/lib/settings";
import type { OptionOut, SuggestionOut } from "@/lib/llm/schemas";
import type { Choice } from "./machine";

/** States that show the shared view (both confirmed it, §7.3). */
const SHARED_STATES: SessionState[] = ["shared_review", "options_shown", "recommendation_shown", "planning", "wrap_up"];

export interface SharedView {
  A: { label: string; text: string; edited: boolean };
  B: { label: string; text: string; edited: boolean };
  agree: string[];
  differ: string[];
  misunderstandings: string[];
}

/** The state as clients see it. A safety stop is sent as "stopped" to both partners, so
 *  the partner's device never learns that it was a safety stop (§8.7). */
export type ViewState = Exclude<SessionState, "safety_stop"> | "stopped";

/** Wrap-up choices (M9). Choices are not content: each partner is told the other's (§8.4, G18). */
export interface WrapUpChoices {
  saveChoice: SaveChoice;
  deletedForMe: boolean;
  deleteBoth: boolean;
  done: boolean;
}

/** What the partner can see of the other's presence: no timestamps, no activity. */
export type PartnerPresence = "offline" | "online" | "here";

export interface SessionView {
  id: string;
  version: number;
  state: ViewState;
  topicType: TopicType;
  createdAt: string;
  cancelReason: CancelReason | null;
  startedByMe: boolean;
  /** The starter's note to the partner (DR7). Written to be read by both. */
  note: string | null;
  /** 1–6 for the SessionBar / stepper; null outside the active steps. */
  step: number | null;
  /** While paused: who paused and why (no content), and when (for the timer). */
  pause: { byMe: boolean; kind: PauseKind; at: string; resumeTo: SessionState | null } | null;
  /** Only for the partner whose entry stopped the session: show the help directory (screen 19). */
  showHelp: boolean;
  /** The session was closed: when it ended, and whether both chose to keep it. */
  closedAt: string | null;
  saved: { remember: boolean; forgotBy: "me" | "partner" | null } | null;
  /** The saved content was deleted for both of you. */
  deletedForBoth: boolean;
  /** A partner tapped Leave and ended the session (T3); keep = they'd like to keep the
   *  summary and plan (a save choice, so the partner is told, §8.4). */
  left: { byMe: boolean; keep: boolean } | null;
  /** Leave can offer "Keep the summary and plan": something shared exists to keep. */
  canKeep: boolean;
  /** Plan-together mode (screen 22): where both idea lists meet, in the AI's words and my language. */
  ideas: {
    title: string;
    overlaps: string[];
    differences: { idea: string; label: string }[];
    suggestedPlan: string;
  } | null;
  /** Wrap-up: "Remember for next time" is possible only if both turned on "Remember past sessions". */
  canRemember: boolean;
  /** T5 / G12: an earlier session you both chose to remember, which the AI may use as
   *  background in this session's shared steps. Shown to both, with a way to forget it. */
  memory: { id: string; closedAt: string } | null;
  /** "working" / "break" while the AI has something to do; the same for both (§9.3). */
  assistant: AiStatus;
  /** My own check-in rating is mine only; the partner only sees that I checked in.
   *  questions / summary are mine only (private, §8.1). */
  me: {
    label: string;
    role: Role;
    joined: boolean;
    checkIn: number | null;
    ready: boolean;
    submitted: boolean;
    questions: Question[] | null; // clarifying: the AI's questions to me
    answered: number;
    clarified: boolean;
    /** The offer of more questions: my choice (null = not yet), and whether the follow-up round is over or under way. */
    wantsMore: boolean | null;
    moreAsked: boolean;
    summary: { text: string; feelings: string[]; needs: string[]; edited: boolean } | null;
    rewriting: boolean;
    confirmed: boolean;
    fair: boolean;
    wantsOptions: boolean;
    wantsSuggestion: boolean;
    planAgreed: boolean;
    /** High heat in my own entry: suggest a pause (DR5). Mine only, never the partner's. */
    heatSuggested: boolean;
    /** I answered or skipped the micro-survey (screen 17). Mine only. */
    surveyDone: boolean;
  } & WrapUpChoices;
  partner: {
    label: string;
    role: Role;
    joined: boolean;
    presence: PartnerPresence;
    /** Absent > 45 s during the session: "Your partner seems to be offline. We'll wait." */
    away: boolean;
    checkedIn: boolean;
    ready: boolean;
    // Progress only, never content (DR1, DR2).
    submitted: boolean;
    clarified: boolean;
    wantsMore: boolean; // tapped "Ask us more questions"
    confirmed: boolean;
    fair: boolean;
    wantsOptions: boolean;
    wantsSuggestion: boolean;
    planAgreed: boolean;
  } & WrapUpChoices;
  /** Both confirmed summaries + insights, once both confirmed (shared_review on). */
  shared: SharedView | null;
  /** The options exist: they can't be asked for again. */
  optionsReady: boolean;
  /** Options (both asked) and the suggestion (both asked), also in a saved session. */
  options: { list: OptionOut[]; suggestion: SuggestionOut | null } | null;
  /** The couple's shared plan while planning; `rev` must come back with every edit. */
  plan: { text: string; rev: number; lastBy: "me" | "partner" | null; tidied: boolean } | null;
  /** Who moved you both on, and how ("Write our own plan" / "We'll take it from here" / "Skip the plan"). */
  choice: { byMe: boolean; kind: Choice } | null;
}

type Labels = Map<string, { label: string; role: Role }>;

async function labelsFor(coupleId: ObjectId): Promise<Labels> {
  const users = await getCollection<UserDoc>("users");
  const list = await users
    .find({ coupleId }, { projection: { username: 1, displayLabel: 1, role: 1 } })
    .toArray();
  return new Map(list.map((u) => [u._id.toHexString(), { label: u.displayLabel ?? u.username, role: u.role }]));
}

/** `content: false` skips the private/shared content (for the "unchanged" poll reply). */
export async function buildView(s: SessionDoc, viewerId: ObjectId, { content = true } = {}): Promise<SessionView> {
  const labels = await labelsFor(s.coupleId);
  const mine = s.participants.find((p) => p.userId.equals(viewerId));
  const theirs = s.participants.find((p) => !p.userId.equals(viewerId));
  if (!mine || !theirs) throw new Error("viewer is not a participant");

  const presence: PartnerPresence = isPresent(theirs.lastSeenAt)
    ? "here"
    : (await isOnline(theirs.userId))
      ? "online"
      : "offline";

  const me = labels.get(mine.userId.toHexString());
  const partner = labels.get(theirs.userId.toHexString());

  // Private content: always read with the viewer's own id (§8.1).
  const questions =
    content && s.state === "clarifying" && (mine.questionCount ?? 0) > 0
      ? (await myQuestions(s._id, viewerId)).slice(0, mine.questionCount) // not follow-ups still being stored
      : null;
  const sum = content && s.state === "reviewing_own" && mine.summaryAt ? await mySummary(s._id, viewerId) : null;
  // A saved session stays readable to both, until a partner deletes it for themselves (M9).
  const savedForMe = s.state === "closed" && !!s.saved && !mine.deletedAt;
  const sv =
    content && ((SHARED_STATES.includes(s.state) && s.sharedAt) || savedForMe) ? await readSharedView(s._id, mine.role) : null;
  const opts =
    content && (s.state === "options_shown" || s.state === "recommendation_shown" || savedForMe) && s.optionsAt
      ? await readOptions(s._id, mine.role)
      : null;
  const planDoc = content && (s.state === "planning" || s.state === "wrap_up" || savedForMe) ? await readPlan(s._id) : null;
  const planMode = s.topicType === "plan";
  const ov =
    content && planMode && ((s.state === "shared_review" && s.sharedAt) || savedForMe) ? await readIdeaOverlap(s._id, mine.role) : null;
  // Memory is used by the shared steps (shared view, options, suggestion).
  const mem = content && ["reviewing_own", ...SHARED_STATES].includes(s.state) ? await rememberedSession(s.coupleId, s._id) : null;
  const labelOf = (role: Role) => (role === mine.role ? me?.label : partner?.label) ?? "";
  const shared: SharedView | null = sv && {
    A: { label: labelOf("A"), text: sv.summaries.A, edited: sv.summaries.editedA },
    B: { label: labelOf("B"), text: sv.summaries.B, edited: sv.summaries.editedB },
    agree: sv.agree,
    differ: sv.differ,
    misunderstandings: sv.misunderstandings,
  };
  return {
    id: s._id.toHexString(),
    version: s.version,
    state: s.state === "safety_stop" ? "stopped" : s.state,
    topicType: s.topicType,
    createdAt: s.createdAt.toISOString(),
    cancelReason: s.cancelReason ?? null,
    startedByMe: s.startedBy.equals(viewerId),
    note: s.noteToPartner ?? null,
    step: stepOf(s.state, s.topicType),
    pause:
      s.state === "paused" && s.pause
        ? { byMe: s.pause.by.equals(viewerId), kind: s.pause.kind, at: s.pause.at.toISOString(), resumeTo: s.prevState ?? null }
        : null,
    showHelp: s.state === "safety_stop" && !!s.safety?.by.equals(viewerId),
    closedAt: s.state === "closed" && s.closedAt ? s.closedAt.toISOString() : null,
    saved: s.state === "closed" && s.saved
      ? { remember: s.saved.remember, forgotBy: s.saved.forgotBy ? (s.saved.forgotBy.equals(viewerId) ? "me" : "partner") : null }
      : null,
    deletedForBoth: !!s.deletedAt,
    left: s.left ? { byMe: s.left.by.equals(viewerId), keep: s.left.keep } : null,
    canKeep: canKeepOnLeave(s),
    memory: mem?.closedAt ? { id: mem._id.toHexString(), closedAt: mem.closedAt.toISOString() } : null,
    ideas: ov && {
      title: ov.title,
      overlaps: ov.overlaps,
      differences: ov.differences.map((d) => ({ idea: d.idea, label: labelOf(d.from) })),
      suggestedPlan: ov.suggestedPlan,
    },
    canRemember: s.state === "wrap_up" && (await bothRememberPast(s.coupleId)),
    me: {
      label: me?.label ?? "",
      role: mine.role,
      joined: !!mine.joinedAt,
      checkIn: mine.checkIn?.rating ?? null,
      ready: !!mine.readyAt,
      submitted: !!mine.submittedAt,
      questions,
      answered: mine.answeredCount ?? 0,
      clarified: clarified(s, mine),
      wantsMore: mine.wantsMore ?? null,
      moreAsked: mine.moreCount !== undefined,
      summary: sum && { text: sum.summary, feelings: sum.keyFeelings, needs: sum.keyNeeds, edited: sum.edited },
      rewriting: !!mine.rewriting,
      confirmed: !!mine.ownConfirmedAt,
      fair: !!mine.fairAt,
      wantsOptions: !!mine.wantsOptions,
      wantsSuggestion: !!mine.wantsSuggestion,
      planAgreed: !!mine.planAgreedAt,
      heatSuggested: isActive(s.state) && !!mine.heatAt,
      surveyDone: !!mine.surveyAt,
      ...choices(mine),
    },
    assistant: aiStatus(s),
    partner: {
      label: partner?.label ?? "",
      role: theirs.role,
      joined: !!theirs.joinedAt,
      presence,
      away:
        (isActive(s.state) || s.state === "paused") &&
        (!theirs.lastSeenAt || Date.now() - theirs.lastSeenAt.getTime() > AWAY_NOTICE_MS),
      checkedIn: !!theirs.checkIn,
      ready: !!theirs.readyAt,
      submitted: !!theirs.submittedAt,
      clarified: clarified(s, theirs),
      wantsMore: theirs.wantsMore === true,
      confirmed: !!theirs.ownConfirmedAt,
      fair: !!theirs.fairAt,
      wantsOptions: !!theirs.wantsOptions,
      wantsSuggestion: !!theirs.wantsSuggestion,
      planAgreed: !!theirs.planAgreedAt,
      ...choices(theirs),
    },
    shared,
    optionsReady: !!s.optionsAt,
    options: opts && { list: opts.options, suggestion: s.suggestionAt ? opts.suggestion : null },
    plan: planDoc && {
      text: planDoc.text,
      rev: planDoc.rev,
      lastBy: planDoc.updatedBy ? (planDoc.updatedBy === mine.role ? "me" : "partner") : null,
      tidied: !!planDoc.tidied,
    },
    choice: s.choice ? { byMe: s.choice.by.equals(viewerId), kind: s.choice.kind } : null,
  };
}

/** Done with the questions; not while both asked for more and theirs are still being written. */
function clarified(s: SessionDoc, p: SessionDoc["participants"][number]): boolean {
  return !!p.clarifiedAt && !(bothWantMore(s) && p.moreCount === undefined);
}

function choices(p: SessionDoc["participants"][number]): WrapUpChoices {
  return { saveChoice: p.saveChoice ?? "none", deletedForMe: !!p.deletedAt, deleteBoth: !!p.deleteBoth, done: !!p.doneAt };
}
