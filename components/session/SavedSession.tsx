"use client";

import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { InsightBlock } from "@/components/ui/InsightBlock";
import { Note } from "@/components/ui/Note";
import { Sheet } from "@/components/ui/Sheet";
import { SummaryCard } from "@/components/ui/SummaryCard";
import type { SessionView } from "@/lib/session/views";
import { topicTitle } from "./topics";
import type { Act } from "./CoreBits";

// A session both partners chose to keep (M9, spec §7.3 wrap_up, §8.4, T5). Shows the
// confirmed summaries and the plan. Either partner can "Forget this" (memory off) or
// delete it for themselves; "Delete for both" needs both taps. Each is told of the
// other's changes (G18). No Figma frame: built from the shared-review components.
export function SavedSession({ view, act }: { view: SessionView; act: Act }) {
  const p = view.partner;
  const saved = view.saved!;
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"me" | "both" | null>(null);
  const run = async (body: object) => {
    setBusy(true);
    setConfirm(null);
    await act(body);
    setBusy(false);
  };
  const date = view.closedAt
    ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dhaka" }).format(new Date(view.closedAt))
    : "";
  const sv = view.shared;
  const notices = [
    saved.forgotBy === "partner" && `${p.label} turned off “Remember for next time”. The save itself stays.`,
    p.deletedForMe && `${p.label} removed this from their list. It's deleted once you remove it too.`,
    p.deleteBoth && !view.me.deleteBoth && `${p.label} asked to delete this for both of you (1 of 2).`,
  ].filter(Boolean) as string[];
  const bothTaps = Number(view.me.deleteBoth) + Number(p.deleteBoth);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <Chip tone="OK">Saved by both of you</Chip>
          {saved.remember && <Chip tone="AI">Remembered for next time</Chip>}
        </div>
        <h1 className="text-title text-ink">{topicTitle(view.topicType)}</h1>
        {date && <p className="text-small text-ink-3">{date}</p>}
      </div>

      <div aria-live="polite" className="flex flex-col gap-3">
        {notices.map((n) => (
          <Note key={n} tone="Info" role="status">
            {n}
          </Note>
        ))}
      </div>

      {sv && (
        <>
          {(["A", "B"] as const).map((role) => (
            <SummaryCard key={role} owner={role} overline={`${sv[role].label.toUpperCase()} · CONFIRMED`} editedBy={sv[role].edited ? sv[role].label : undefined}>
              {sv[role].text}
            </SummaryCard>
          ))}
        </>
      )}
      {!sv && view.ideas && (
        <>
          {view.ideas.overlaps.length > 0 && <InsightBlock tone="agree" title="You both listed" items={view.ideas.overlaps} />}
          {view.ideas.differences.length > 0 && (
            <InsightBlock tone="differ" title="Only one of you listed" items={view.ideas.differences.map((d) => `${d.idea} (${d.label})`)} />
          )}
        </>
      )}
      {view.plan?.text && (
        <section className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4">
          <p className="text-overline text-ok">YOUR PLAN</p>
          <p className="whitespace-pre-line text-body text-ink">{view.plan.text}</p>
        </section>
      )}

      {saved.remember && (
        <div className="flex flex-col gap-2">
          <Button variant="quiet" onClick={() => run({ type: "forget" })} disabled={busy}>
            Forget this
          </Button>
          <p className="text-small text-ink-3">Turns off &ldquo;Remember for next time&rdquo;. {p.label} will be told.</p>
        </div>
      )}

      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={() => setConfirm("me")} disabled={busy}>
            Delete for me
          </Button>
          <Button variant="danger" onClick={() => setConfirm("both")} disabled={busy || view.me.deleteBoth}>
            {bothTaps ? `Delete for both (${bothTaps} of 2)` : "Delete for both"}
          </Button>
        </div>
        <p className="text-small text-ink-3">&ldquo;Delete for both&rdquo; needs both of you to tap it.</p>
      </div>
      <ButtonLink href="/home" variant="ghost">
        Back to home
      </ButtonLink>

      <Sheet open={confirm === "me"} onClose={() => setConfirm(null)} label="Delete for me?">
        <div className="flex flex-col gap-4">
          <h2 className="text-title text-ink">Remove this from your list?</h2>
          <p className="text-body text-ink-2">
            You won&apos;t see it again. {p.label} keeps their copy and will be told. Once you have both removed it, it&apos;s deleted.
          </p>
          <Button variant="danger" onClick={() => run({ type: "delete_me" })}>Delete for me</Button>
          <Button variant="ghost" onClick={() => setConfirm(null)}>Keep it</Button>
        </div>
      </Sheet>
      <Sheet open={confirm === "both"} onClose={() => setConfirm(null)} label="Delete for both?">
        <div className="flex flex-col gap-4">
          <h2 className="text-title text-ink">Delete this for both of you?</h2>
          <p className="text-body text-ink-2">
            {p.deleteBoth
              ? `${p.label} already asked. When you tap it too, it's deleted for both of you now.`
              : `${p.label} will be asked too. It's deleted only when you both tap it.`}
          </p>
          <Button variant="danger" onClick={() => run({ type: "delete_both" })}>Delete for both</Button>
          <Button variant="ghost" onClick={() => setConfirm(null)}>Keep it</Button>
        </div>
      </Sheet>
    </div>
  );
}
