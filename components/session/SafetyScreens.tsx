"use client";

import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { MaskIcon } from "@/components/ui/Icon";
import { Note } from "@/components/ui/Note";
import type { SessionView } from "@/lib/session/views";
import { HelpDirectory } from "./HelpDirectory";
import { HelpSheet } from "./SessionSheets";
import type { Act } from "./CoreBits";

// Safety stop (spec §8.7, T6). The writer whose entry showed a cue sees the help
// directory privately (screen 19). The partner only sees that the session was
// paused (screen 23), never why. Both are shown the "stopped" state.

/** Screen 19: the writer only. */
export function SafetyHelp({ partnerLabel }: { partnerLabel: string }) {
  return (
    <div className="flex flex-col items-center gap-5 text-center">
      <span className="flex size-16 items-center justify-center rounded-full bg-help-soft text-help-ink" aria-hidden>
        <MaskIcon name="shield-24-ink" size={30} />
      </span>
      <div className="flex flex-col gap-3">
        <h1 className="text-title text-ink">Let&apos;s pause here</h1>
        <p lang="bn" className="text-bangla-lg text-help-ink">আপনি একা নন। সাহায্য পাওয়া যায়।</p>
        <p className="text-body text-ink-2">
          Something you wrote suggests you might not be safe right now, so we&apos;ve paused the session.{" "}
          {partnerLabel} only sees &ldquo;This session has been paused&rdquo;, never why.
        </p>
      </div>
      <div className="mt-1 w-full">
        <HelpDirectory />
      </div>
      <div className="w-full text-left">
        <Note tone="Private">Only you can see this screen. What you wrote in this session has been deleted.</Note>
      </div>
      <ButtonLink href="/home">Back to home</ButtonLink>
    </div>
  );
}

/** Screen 23: the partner. No reason, and nothing that hints at one. */
export function SessionStopped() {
  const [help, setHelp] = useState(false);
  return (
    <div className="flex flex-col items-center gap-5 text-center">
      <span className="flex size-16 items-center justify-center rounded-full bg-surface-2 text-ink-2" aria-hidden>
        <MaskIcon name="pause-24-ink" size={30} />
      </span>
      <div className="flex flex-col gap-2">
        <h1 className="text-title text-ink">This session has been paused</h1>
        <p className="text-body text-ink-2">
          Nothing more will be shared, and what you both wrote has been deleted. You can start again another time.
        </p>
      </div>
      <div className="w-full text-left">
        <Note tone="Help">If you&apos;d like support yourself, Help is always in the menu.</Note>
      </div>
      <ButtonLink href="/home">Back to home</ButtonLink>
      <Button variant="ghost" onClick={() => setHelp(true)}>
        Help contacts
      </Button>
      <HelpSheet open={help} onClose={() => setHelp(false)} />
    </div>
  );
}

/** DR5: a high-heat entry suggests a pause, to its writer only. The partner sees the same
 *  cool-down as after a tense check-in ("Cool-down started by…"), never the reason. */
export function HeatSuggestion({ view, act }: { view: SessionView; act: Act }) {
  const [busy, setBusy] = useState(false);
  const run = async (type: string) => {
    setBusy(true);
    await act({ type });
    setBusy(false);
  };
  return (
    <div role="status" className="flex flex-col gap-4 rounded-2xl bg-ai-soft p-4">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface text-ai-ink" aria-hidden>
          <MaskIcon name="wind-24-ink" size={20} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col text-ai-ink">
          <p className="text-body font-medium">This sounds hard right now. Take 2 minutes?</p>
          <p className="text-small">
            A short breathing pause often helps. {view.partner.label} will pause with you, and won&apos;t be told why.
          </p>
        </div>
      </div>
      <Button variant="secondary" onClick={() => run("heat_pause")} disabled={busy}>
        Start a 2-minute cool-down
      </Button>
      <Button variant="ghost" onClick={() => run("heat_dismiss")} disabled={busy} className="h-11">
        I&apos;m okay, keep going
      </Button>
    </div>
  );
}
