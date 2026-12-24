"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { ButtonLink } from "@/components/ui/Button";
import { Chip, type ChipTone } from "@/components/ui/Chip";
import { Note } from "@/components/ui/Note";
import { SessionShell } from "@/components/ui/SessionShell";
import { WebHeader } from "@/components/ui/WebHeader";
import { WhoIsHere } from "@/components/ui/WhoIsHere";
import { CheckIn } from "@/components/session/CheckIn";
import { Clarifying } from "@/components/session/Clarifying";
import { AssistantBreak, type Act, type ActOpts } from "@/components/session/CoreBits";
import { Options } from "@/components/session/Options";
import { Planning } from "@/components/session/Planning";
import { WrapUp } from "@/components/session/WrapUp";
import { Survey } from "@/components/session/Survey";
import { PlanTogether } from "@/components/session/PlanTogether";
import { PLAN_STEPS } from "@/components/ui/SessionSteps";
import Link from "next/link";
import { SavedSession } from "@/components/session/SavedSession";
import { HeatSuggestion, SafetyHelp, SessionStopped } from "@/components/session/SafetyScreens";
import { ReviewOwn } from "@/components/session/ReviewOwn";
import { SharedReview } from "@/components/session/SharedReview";
import { Telling } from "@/components/session/Telling";
import { InviteCard } from "@/components/session/InviteCard";
import { PauseScreen } from "@/components/session/PauseScreen";
import { HelpSheet, LeaveSheet } from "@/components/session/SessionSheets";
import { usePoll } from "@/components/session/usePoll";
import { isActive } from "@/lib/session/machine";
import type { SessionView } from "@/lib/session/views";
import WaitingRoom from "./WaitingRoom";

const POLL_MS = 2_000; // §5.2
const PLAN_POLL_MS = 1_000; // while writing the plan together, so each other's typing shows up quickly
const HEARTBEAT_MS = 10_000; // §7.2

type Unchanged = { unchanged: true; version: number; presence: SessionView["partner"]["presence"]; away: boolean };

export default function SessionRoom({
  initial,
  userChip,
}: {
  initial: SessionView;
  userChip: { tone: ChipTone; label: string };
}) {
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [misses, setMisses] = useState(0);
  const [sheet, setSheet] = useState<"help" | "leave" | null>(null);
  // Stop polling once nothing can change any more (a saved session can still be
  // forgotten or deleted by the partner, so keep polling that one).
  const ended =
    view.state === "cancelled" || view.state === "stopped" || (view.state === "closed" && (!view.saved || view.me.deletedForMe));
  const live = !ended;

  // Poll with ?since=<version>: an unchanged session only refreshes presence.
  usePoll(async () => {
    try {
      const res = await fetch(`/api/session/${view.id}/state?since=${view.version}`, { cache: "no-store" });
      if (res.status === 401) return router.replace("/login");
      if (res.status === 404) return router.replace("/home");
      if (res.ok) {
        const data: SessionView | Unchanged = await res.json();
        setView((v) =>
          "unchanged" in data
            ? { ...v, partner: { ...v.partner, presence: data.presence, away: data.away } }
            : data.version < v.version
              ? v // an older answer (sent before my last action) never replaces a newer view
              : data,
        );
        setMisses(0);
        return;
      }
    } catch {}
    setMisses((m) => m + 1);
  }, view.state === "planning" ? PLAN_POLL_MS : POLL_MS, live);

  usePoll(async () => {
    await fetch(`/api/session/${view.id}/heartbeat`, { method: "POST" }).catch(() => {});
  }, HEARTBEAT_MS, live);

  /** Sends an action; the server answers with the new view (or 409 if not allowed now). */
  const act = useCallback(
    async (body: object, opts?: ActOpts) => {
      const res = await fetch(`/api/session/${view.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }).catch(() => null);
      opts?.report?.(res?.status ?? 0);
      if (res?.ok) {
        setView(await res.json());
        return true;
      }
      if (res?.status === 409) {
        // The state moved on (e.g. the partner acted first): catch up.
        const fresh = await fetch(`/api/session/${view.id}/state`, { cache: "no-store" }).catch(() => null);
        if (fresh?.ok) setView(await fresh.json());
      }
      return false;
    },
    [view.id],
  );

  async function leave(keep: boolean) {
    setSheet(null);
    if (await act({ type: "leave", keep })) router.push("/home");
  }

  const slow = misses >= 3 && (
    <Note tone="Info" role="status">The connection is slow. Trying again…</Note>
  );
  const sheets = (
    <>
      <HelpSheet
        open={sheet === "help"}
        onClose={() => setSheet(null)}
        onPause={isActive(view.state) ? () => { setSheet(null); act({ type: "pause" }); } : undefined}
      />
      <LeaveSheet
        open={sheet === "leave"}
        onClose={() => setSheet(null)}
        onLeave={leave}
        partnerLabel={view.partner.label}
        canKeep={view.canKeep}
      />
    </>
  );

  // Paused: the dark cool-down screen (screen 18), no header.
  if (view.state === "paused") {
    return (
      <>
        {slow && <div className="theme-dark px-4 pt-3">{slow}</div>}
        <PauseScreen view={view} act={act} onLeave={() => setSheet("leave")} />
        {sheets}
      </>
    );
  }

  // After Finish: the micro-survey (screen 17), each partner on their own; then Home.
  if ((view.state === "wrap_up" || view.state === "closed") && view.me.done && !view.me.surveyDone) {
    return (
      <>
        <WebHeader>
          <Chip tone="Neutral" dot={false}>Session ended</Chip>
        </WebHeader>
        <main className="mx-auto flex w-full max-w-[480px] flex-1 flex-col px-4 py-6 lg:max-w-[600px] lg:px-0 lg:py-10">
          <Survey view={view} act={act} />
        </main>
      </>
    );
  }

  // Active states: SessionShell (SessionBar on mobile; header + rails on web).
  if (isActive(view.state) && view.step) {
    const p = view.partner;
    const here = p.presence === "here";
    return (
      <>
        <SessionShell
          step={view.step}
          stepLabel={
            view.state === "planning" ? "Your plan"
            : view.state === "wrap_up" ? "Wrap-up"
            : view.state === "options_shown" || view.state === "recommendation_shown" ? "Options"
            : undefined
          }
          steps={view.topicType === "plan" ? PLAN_STEPS : undefined}
          partner={{ label: p.label, online: here, status: here ? "online" : "offline" }}
          onHelp={() => setSheet("help")}
          onLeave={() => setSheet("leave")}
          onPause={view.left ? undefined : () => act({ type: "pause" })} // a partner left: nothing to wait for
          rightRail={<RightRail view={view} />}
        >
          {slow}
          {p.away && (
            <Note tone="Info" role="status">
              {p.label} seems to be offline. We&apos;ll wait.
            </Note>
          )}
          <ActiveBody view={view} act={act} />
        </SessionShell>
        {sheets}
      </>
    );
  }

  // Safety stop (§8.7): help for the writer (19); the partner sees only "paused" (23).
  if (view.state === "stopped") {
    return (
      <>
        <WebHeader>
          {view.showHelp ? <Chip tone="Help">Session paused</Chip> : <Chip tone={userChip.tone}>{userChip.label}</Chip>}
        </WebHeader>
        <main
          data-hide-doodles
          className={`mx-auto flex w-full max-w-[480px] flex-1 flex-col px-4 pt-6 pb-8 lg:px-0 lg:py-10 ${
            view.showHelp ? "lg:max-w-[560px]" : "pt-16 lg:max-w-[480px]"
          }`}
        >
          {view.showHelp ? <SafetyHelp partnerLabel={view.partner.label} /> : <SessionStopped />}
        </main>
      </>
    );
  }

  return (
    <>
      <WebHeader>
        {view.state === "closed" ? <Chip tone="Neutral" dot={false}>Session ended</Chip> : <Chip tone={userChip.tone}>{userChip.label}</Chip>}
      </WebHeader>
      <main
        className={`mx-auto flex w-full max-w-[480px] flex-1 flex-col lg:py-10 ${
          view.saved && !view.me.deletedForMe ? "lg:max-w-[880px]" : "lg:max-w-[520px]"
        }`}
      >
        {slow && <div className="px-4 pt-3 lg:px-0">{slow}</div>}
        <Body view={view} onChange={setView} act={act} />
      </main>
    </>
  );
}

function Body({ view, onChange, act }: { view: SessionView; onChange: (v: SessionView) => void; act: Act }) {
  if (view.state === "waiting") {
    if (!view.me.joined) {
      return (
        <div className="px-4 py-6 lg:p-0">
          <InviteCard view={view} />
        </div>
      );
    }
    return <WaitingRoom view={view} onChange={onChange} />;
  }
  if (view.state === "cancelled") return <Cancelled view={view} />;
  if (view.state === "closed") {
    if (view.saved && !view.me.deletedForMe) {
      return (
        <div className="px-4 py-6 lg:p-0">
          <SavedSession view={view} act={act} />
        </div>
      );
    }
    if (view.deletedForBoth) return <Ended title="Deleted for both of you" body="Nothing from this session is kept." />;
    if (view.me.deletedForMe) return <Ended title="Removed from your list" body="You won't see this session again." />;
    if (view.left && !view.left.byMe)
      return <Ended title={`${view.partner.label} left the session`} body="Nothing from it was kept. Either of you can start a new session from home any time." />;
    return <Ended title="This session has ended" body="Nothing from it was kept. You can start a new session from home any time." />;
  }
  return <Ended title="This session has ended" body="You can start a new session from home any time." />;
}

/** The partner's progress in this step: status only, never content (DESIGN.md §2). */
function partnerChip(view: SessionView): [string, ChipTone] {
  const p = view.partner;
  if (p.presence !== "here") return ["Offline", "Neutral"];
  const steps: Partial<Record<SessionView["state"], [string, string, boolean]>> = {
    check_in: ["Checked in", "Checking in", p.checkedIn],
    telling: ["Shared", "Writing", p.submitted],
    clarifying: ["Done", "Answering", p.clarified],
    reviewing_own: ["Confirmed", "Reviewing", p.confirmed],
    shared_review: ["Fair", "Reading", p.fair],
    options_shown: ["Asked for one", "Reading", p.wantsSuggestion],
    planning: ["Agreed", "Reading", p.planAgreed],
    wrap_up: ["Finished", "Choosing", p.done],
  };
  const st = steps[view.state];
  if (!st) return ["Here", "OK"];
  return st[2] ? [st[0], "OK"] : [st[1], "Neutral"];
}

/** Web right rail: WHO'S HERE + a context note (DESIGN.md §3). */
function RightRail({ view }: { view: SessionView }) {
  const p = view.partner;
  const [chip, tone] = partnerChip(view);
  const mine: [string, ChipTone] =
    (view.state === "reviewing_own" && view.me.confirmed) ? ["Confirmed", "OK"]
    : view.state === "planning" && view.me.planAgreed ? ["Agreed", "OK"]
    : view.state === "wrap_up" && view.me.done ? ["Finished", "OK"]
    : ["Here", "OK"];
  const planMode = view.topicType === "plan";
  const note: Partial<Record<SessionView["state"], React.ReactNode>> = planMode ? {
    check_in: <>Your check-in answer is private. {p.label} only sees that you&apos;re done.</>,
    telling: <>Only the AI reads your list. It shows you both where your ideas meet, in its own words.</>,
    shared_review: <>Either of you can start from this or write your own plan. {p.label} will see who chose.</>,
    wrap_up: <>{p.label} is told what you choose to keep or delete, never what you wrote.</>,
  } : {
    check_in: <>Your check-in answer is private. {p.label} only sees that you&apos;re done.</>,
    telling: "Only you can see this. Your partner can't.",
    clarifying: <>Your answers are private. {p.label} only sees that you&apos;re done, and if you ask for more questions.</>,
    reviewing_own: <>Only you see your summary until you confirm it. Corrections stay private.</>,
    shared_review: <>An &ldquo;edited&rdquo; marker shows that a summary was corrected, never what was changed.</>,
    wrap_up: <>{p.label} is told what you choose to keep or delete, never what you wrote.</>,
  };
  const info: Partial<Record<SessionView["state"], React.ReactNode>> = {
    options_shown: <>Options only appear when you both tap &ldquo;Show options&rdquo;. A single suggestion needs both taps too.</>,
    recommendation_shown: <>You both asked for a suggestion. It&apos;s an idea, not a verdict.</>,
  };
  return (
    <>
      <WhoIsHere
        people={[
          { role: view.me.role, label: view.me.label, you: true, chip: mine[0], tone: mine[1] },
          { role: p.role, label: p.label, chip, tone },
        ]}
      />
      {note[view.state] && <Note tone="Private">{note[view.state]}</Note>}
      <MemoryNote view={view} />
      {info[view.state] && <Note tone="Info">{info[view.state]}</Note>}
    </>
  );
}

function ActiveBody({ view, act }: { view: SessionView; act: Act }) {
  // §9.3: the assistant can't be reached → both see the break; the session keeps its state.
  // A partner still writing their side keeps their editor (the break is about the other's entry).
  const writing = view.state === "telling" && !view.me.submitted;
  if (view.assistant.status === "break" && !writing) return <AssistantBreak view={view} act={act} />;
  return (
    <>
      {view.me.heatSuggested && <HeatSuggestion view={view} act={act} />}
      <StepBody view={view} act={act} />
      <div className="lg:hidden">
        <MemoryNote view={view} />
      </div>
    </>
  );
}

/** T5 / G12: say when the AI may use a session you both chose to remember, and how to forget it. */
function MemoryNote({ view }: { view: SessionView }) {
  if (!view.memory || view.state === "planning" || view.state === "wrap_up") return null;
  const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Dhaka" }).format(
    new Date(view.memory.closedAt),
  );
  return (
    <Note tone="AI">
      The AI can also use your session from {date}, which you both chose to remember.{" "}
      <Link href={`/session/${view.memory.id}`} className="font-semibold underline">
        See or forget it
      </Link>
    </Note>
  );
}

function StepBody({ view, act }: { view: SessionView; act: Act }) {
  switch (view.state) {
    case "check_in":
      return <CheckIn view={view} act={act} />;
    case "telling":
      return <Telling view={view} act={act} />;
    case "clarifying":
      return <Clarifying view={view} act={act} />;
    case "reviewing_own":
      return <ReviewOwn view={view} act={act} />;
    case "shared_review":
      return view.topicType === "plan" ? <PlanTogether view={view} act={act} /> : <SharedReview view={view} act={act} />;
    case "options_shown":
    case "recommendation_shown":
      return <Options view={view} act={act} />;
    case "planning":
      return <Planning view={view} act={act} />;
    case "wrap_up":
      return <WrapUp view={view} act={act} />;
    default:
      return null;
  }
}

function Ended({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-10 text-center lg:px-0">
      <h1 className="text-title text-ink">{title}</h1>
      <p className="text-body text-ink-2">{body}</p>
      <ButtonLink href="/home" className="mt-4">
        Back to home
      </ButtonLink>
    </div>
  );
}

// §7.1: gentle notes; no reasons beyond what the partner chose to share.
function Cancelled({ view }: { view: SessionView }) {
  const p = view.partner.label;
  if (view.cancelReason === "not_now" && view.startedByMe)
    return <Ended title={`${p} can't join right now`} body="Try again later 🙂" />;
  if (view.cancelReason === "timeout")
    return (
      <Ended
        title="The invite has closed"
        body="It stayed open for 30 minutes. You can start a new one any time."
      />
    );
  if (view.cancelReason === "cancel" && !view.startedByMe)
    return <Ended title={`${p} cancelled the invite`} body="That's okay. Either of you can start a new one any time." />;
  return <Ended title="This invite has ended" body="You can start a new session from home any time." />;
}
