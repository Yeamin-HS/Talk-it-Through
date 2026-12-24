"use client";

import { useEffect, useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { COOLDOWN_MS } from "@/lib/session/machine";
import type { SessionView } from "@/lib/session/views";

// Screen 18 "Pause & cool-down" (dark tokens). Either partner can pause or
// leave (T3); the session resumes when both are here and the timer ends, or
// sooner if both tap "I'm ready". The server does it (lib/session/machine.ts), so both move together.
function pauseLabel(v: SessionView): string {
  const who = v.pause?.byMe ? "you" : v.partner.label;
  switch (v.pause?.kind) {
    case "cooldown":
      return `Cool-down started by ${who}`;
    case "leave":
      return v.pause.byMe ? "You left for now" : `${v.partner.label} left for now`;
    case "offline":
      return `${v.partner.label} seems to be offline`;
    case "assistant":
      return "Paused: the assistant needs a longer break";
    default:
      return `Paused by ${who}`;
  }
}

function useClock(startIso: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const elapsed = Math.max(0, now - new Date(startIso).getTime());
  const left = Math.max(0, COOLDOWN_MS - elapsed);
  const mm = Math.floor(left / 60_000);
  const ss = Math.floor((left % 60_000) / 1000);
  // 10 s cycle: breathe in for 4, out for 6 (matches .animate-breathe)
  const phase = (now % 10_000) < 4_000 ? "Breathe in" : "Breathe out";
  return { over: left === 0, timer: `${mm}:${String(ss).padStart(2, "0")}`, phase };
}

export function PauseScreen({
  view,
  act,
  onLeave,
}: {
  view: SessionView;
  act: (body: object) => Promise<boolean>;
  onLeave: () => void;
}) {
  const { over, timer, phase } = useClock(view.pause?.at ?? new Date().toISOString());
  const [busy, setBusy] = useState(false);
  const p = view.partner;
  const partnerLeft = view.pause?.kind === "leave" && !view.pause.byMe;
  const partnerChip: [string, "OK" | "Neutral"] = partnerLeft
    ? ["Left for now", "Neutral"]
    : p.presence !== "here"
      ? ["Offline", "Neutral"]
      : p.ready
        ? ["Ready", "OK"]
        : ["Not ready yet", "Neutral"];

  async function imReady() {
    setBusy(true);
    await act({ type: "ready" });
    setBusy(false);
  }

  return (
    <div className="theme-dark flex min-h-dvh w-full flex-1 flex-col items-center px-4 py-10">
      <div className="flex w-full max-w-[360px] flex-col items-center gap-5 text-center">
        <Chip tone="Neutral">{pauseLabel(view)}</Chip>

        <div className="relative flex size-[220px] items-center justify-center" aria-hidden>
          <span className="absolute inset-0 rounded-full bg-a opacity-[0.14]" />
          <span className="absolute inset-[25px] rounded-full bg-a opacity-[0.28]" />
          <span className="animate-breathe relative flex size-[120px] items-center justify-center rounded-full bg-a text-heading text-action-ink">
            {phase}
          </span>
        </div>

        <p className="text-display text-ink" aria-label={`Time left ${timer}`}>
          {timer}
        </p>
        <div className="flex flex-col gap-3">
          <p className="text-body text-ink">Take a moment. Breathe in for 4, out for 6.</p>
          <p className="text-small text-ink-2">
            {view.pause?.kind === "assistant"
              ? "We couldn't reach the assistant. You can continue later; nothing has been lost."
              : "Your words are saved. Nothing moves on while you're paused."}
          </p>
        </div>

        <div className="flex w-full flex-col gap-3 rounded-2xl border border-border bg-surface p-4 text-left" aria-live="polite">
          <div className="flex items-center gap-3">
            <Avatar who={view.me.role} label={view.me.label} />
            <span className="min-w-0 flex-1 truncate text-body text-ink">{view.me.label} (you)</span>
            <Chip tone={view.me.ready ? "OK" : "Neutral"}>{view.me.ready ? "Ready" : "Not ready yet"}</Chip>
          </div>
          <div className="flex items-center gap-3">
            <Avatar who={p.role} label={p.label} />
            <span className="min-w-0 flex-1 truncate text-body text-ink">{p.label}</span>
            <Chip tone={partnerChip[1]}>{partnerChip[0]}</Chip>
          </div>
        </div>

        {over ? (
          <p className="text-body text-ink" role="status">
            {p.presence === "here"
              ? "Taking you both back to where you were…"
              : `${p.label} is offline. You'll both go back as soon as they're here.`}
          </p>
        ) : (
          <Button onClick={imReady} disabled={view.me.ready || busy}>
            {view.me.ready ? `Waiting for ${p.label}…` : "I'm ready"}
          </Button>
        )}
        <Button variant="secondary" onClick={onLeave} disabled={busy}>
          Leave session
        </Button>
        <p className="text-small text-ink-3">
          You both go back by yourselves when the timer ends, or sooner if you both tap &ldquo;I&apos;m ready&rdquo;. Leaving ends the session for both of you.
        </p>
      </div>
    </div>
  );
}
