"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { MaskIcon } from "@/components/ui/Icon";
import { InsightBlock } from "@/components/ui/InsightBlock";
import { Note } from "@/components/ui/Note";
import type { SessionView } from "@/lib/session/views";
import { AskForOptions, Working, type Act } from "./CoreBits";

// Screen 22 "Plan together" (spec §7.3 plan-together mode, DR7). Each partner listed
// ideas privately; the AI shows, in its own words, what they both listed, what only one
// listed, and a starting point. Either partner can take it or write their own (T3), or
// both can ask for options first (T2).
export function PlanTogether({ view, act }: { view: SessionView; act: Act }) {
  const [busy, setBusy] = useState(false);
  const ideas = view.ideas;
  if (!ideas) return <Working title="Finding where your ideas meet…" body="I'm reading both lists now." />;

  const run = async (type: string) => {
    setBusy(true);
    await act({ type });
    setBusy(false);
  };
  const title = ideas.title ? `${ideas.title}: where your ideas meet` : "Where your ideas meet";

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Chip tone="A">Plan together</Chip>
        <Chip tone="Private">Ideas listed privately</Chip>
      </div>
      <div className="flex flex-col gap-3">
        <h1 className="text-title text-ink">{title}</h1>
        <p className="text-body text-ink-2">You each listed ideas on your own. Here&apos;s what overlaps and what&apos;s different.</p>
      </div>
      {ideas.overlaps.length > 0 && <InsightBlock tone="agree" title="You both listed" items={ideas.overlaps} />}
      {ideas.differences.length > 0 && (
        <InsightBlock tone="differ" title="Only one of you listed" items={ideas.differences.map((d) => `${d.idea} (${d.label})`)} />
      )}
      <section className="flex flex-col gap-2 rounded-2xl bg-ai-soft p-4">
        <p className="flex items-center gap-2 text-label text-ai-ink">
          <MaskIcon name="sparkle-24-ink" size={18} />A starting point you can change
        </p>
        <p className="whitespace-pre-line text-body text-ink">{ideas.suggestedPlan}</p>
      </section>
      <Note tone="AI">This is in the AI&apos;s own words, not your lists. It&apos;s an idea, not a decision.</Note>
      <AskForOptions view={view} act={act} />
      <Button onClick={() => run("use_suggested_plan")} disabled={busy}>
        Use this as our plan
      </Button>
      <Button variant="ghost" onClick={() => run("write_plan")} disabled={busy}>
        Write our own instead
      </Button>
    </>
  );
}
