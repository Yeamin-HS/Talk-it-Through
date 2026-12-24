"use client";

import { useEffect, useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Chip, type ChipTone } from "@/components/ui/Chip";
import { MaskIcon } from "@/components/ui/Icon";
import { Note } from "@/components/ui/Note";
import { Spinner } from "@/components/ui/Spinner";
import { Elapsed, useElapsed } from "@/components/ui/Elapsed";
import { AI_RETRY_MS } from "@/lib/session/machine";
import type { SessionView } from "@/lib/session/views";

/** `report` gets the HTTP status (0 = network), e.g. to tell a 503 "short break" from a 409. */
export type ActOpts = { report?: (status: number) => void };
export type Act = (body: object, opts?: ActOpts) => Promise<boolean>;

/** After this long, Working adds a line saying the wait is normal (free-tier pacing can add a minute). */
const SLOW_MS = 15_000;

/** The AI is working on something: always says what, never just a spinner (spec §10).
 *  The ring turns around the sparkle so it's clear something is still happening. */
export function Working({ title, body }: { title: string; body?: string }) {
  const secs = useElapsed();
  const slow = secs * 1000 >= SLOW_MS;
  return (
    <div role="status" aria-busy className="flex items-start gap-3 rounded-2xl bg-ai-soft p-4">
      <span className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-surface text-ai-ink">
        <Spinner size={40} stroke={2.5} className="absolute inset-0 text-ai" />
        <MaskIcon name="sparkle-24-ink" size={18} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col text-ai-ink">
        <div className="flex items-baseline gap-3">
          <p className="min-w-0 flex-1 text-body font-medium">{title}</p>
          <Elapsed secs={secs} className="text-small" />
        </div>
        {body && <p className="text-small">{body}</p>}
        {slow && <p className="text-small">This can take up to a minute. Your words are saved.</p>}
      </div>
    </div>
  );
}

/** Both partners with a status chip each (screen 12 status card). Status only, never content. */
export function StatusCard({
  view,
  mine,
  theirs,
}: {
  view: SessionView;
  mine: [string, ChipTone];
  theirs: [string, ChipTone];
}) {
  const rows = [
    { role: view.me.role, label: `${view.me.label} (you)`, avatar: view.me.label, chip: mine },
    { role: view.partner.role, label: view.partner.label, avatar: view.partner.label, chip: theirs },
  ];
  return (
    <div className="flex w-full flex-col gap-3 rounded-2xl border border-border bg-surface p-4 text-left" aria-live="polite">
      {rows.map((r) => (
        <div key={r.role} className="flex items-center gap-3">
          <Avatar who={r.role} label={r.avatar} />
          <span className="min-w-0 flex-1 truncate text-body text-ink">{r.label}</span>
          <Chip tone={r.chip[1]}>{r.chip[0]}</Chip>
        </div>
      ))}
    </div>
  );
}

export function Caption({ children }: { children: React.ReactNode }) {
  return <p className="text-center text-small text-ink-3">{children}</p>;
}

/** Screen 20 "Assistant break" (spec §9.3): both partners see it; the session keeps its state. */
export function AssistantBreak({ view, act }: { view: SessionView; act: Act }) {
  // The clock starts after mount, so the server and client render the same thing.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const next = view.assistant.nextAt ? new Date(view.assistant.nextAt).getTime() : 0;
  const left = now === null ? AI_RETRY_MS : Math.max(0, next - now);
  const done = Math.min(1, 1 - left / AI_RETRY_MS);
  const ss = Math.ceil(left / 1000);
  const timer = `${Math.floor(ss / 60)}:${String(ss % 60).padStart(2, "0")}`;

  return (
    <div className="flex flex-col items-center gap-5 text-center">
      <span className="mt-4 flex size-16 items-center justify-center rounded-full bg-ai-soft text-ai-ink" aria-hidden>
        <MaskIcon name="clock-24-ink" size={30} />
      </span>
      <div className="flex flex-col gap-2">
        <h1 className="text-title text-ink">The assistant needs a short break</h1>
        <p lang="bn" className="text-bangla-lg text-ai-ink">সহকারী একটু বিরতি নিচ্ছে।</p>
        <p className="text-body text-ink-2">Your words are saved. We&apos;ll try again by ourselves, and nothing has been lost.</p>
      </div>
      <div className="flex w-full flex-col gap-3 rounded-2xl border border-border bg-surface p-4 text-left">
        <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2" aria-hidden>
          <div className="h-full rounded-full bg-ai transition-[width] duration-500" style={{ width: `${done * 100}%` }} />
        </div>
        <p className="text-small text-ink-2" role="status">
          {now === null ? "Trying again soon" : left > 0 ? `Trying again in ${timer}` : "Trying again now…"} · attempt{" "}
          {view.assistant.attempt + 1}
        </p>
      </div>
      <div className="w-full text-left">
        <Note tone="Info">You both see this message. Your session stays where it was.</Note>
      </div>
      <Button variant="secondary" onClick={() => act({ type: "pause" })}>
        Pause and come back later
      </Button>
    </div>
  );
}

/** A choice that only happens if both partners tap (T2): "Show options", "Suggest one". */
export function BothTap({
  title,
  label,
  mine,
  theirs,
  partnerLabel,
  onTap,
  busy,
}: {
  title: string;
  label: string;
  mine: boolean;
  theirs: boolean;
  partnerLabel: string;
  onTap: () => void;
  busy: boolean;
}) {
  const n = Number(mine) + Number(theirs);
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-surface-2 p-4">
      <div className="flex flex-col gap-1">
        <p className="text-body font-medium text-ink">{title}</p>
        <p className="text-small text-ink-2" aria-live="polite">
          Only happens if you both tap. You: {mine ? "tapped" : "not yet"} · {partnerLabel}: {theirs ? "tapped" : "not yet"}
        </p>
      </div>
      <Button variant="secondary" onClick={onTap} disabled={mine || busy}>
        {n ? `${label} (${n} of 2)` : label}
      </Button>
    </div>
  );
}

/** "Show options" (T2), offered for every topic until the options exist: on the shared view, and
 *  still while planning, in case one partner started the plan before both had asked. */
export function AskForOptions({ view, act, note }: { view: SessionView; act: Act; note?: string }) {
  const [busy, setBusy] = useState(false);
  if (view.optionsReady) return null;
  return (
    <div className="flex flex-col gap-2">
      <BothTap
        title="Want a few ideas from the AI?"
        label="Show options"
        mine={view.me.wantsOptions}
        theirs={view.partner.wantsOptions}
        partnerLabel={view.partner.label}
        onTap={async () => {
          setBusy(true);
          await act({ type: "want_options" });
          setBusy(false);
        }}
        busy={busy}
      />
      {note && <p className="text-small text-ink-3">{note}</p>}
    </div>
  );
}

const CHOICE_TEXT = {
  plan: ["You chose to write your own plan.", "chose to write your own plan."],
  done: ["You chose to take it from here.", "chose to take it from here."],
  skip_plan: ["You chose to skip the plan.", "chose to skip the plan."],
  suggested: ["You chose to start from the suggested plan.", "chose to start from the suggested plan."],
} as const;

/** Tells both who moved them on (T3: either partner may), never just a jump. */
export function ChoiceNote({ view }: { view: SessionView }) {
  const c = view.choice;
  if (!c) return null;
  const [mine, theirs] = CHOICE_TEXT[c.kind];
  return (
    <Note tone="Info" role="status">
      {c.byMe ? mine : `${view.partner.label} ${theirs}`}
    </Note>
  );
}
