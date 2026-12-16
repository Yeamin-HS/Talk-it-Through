"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { InsightBlock } from "@/components/ui/InsightBlock";
import { PartnerStatusRow } from "@/components/ui/PartnerStatusRow";
import { SummaryCard } from "@/components/ui/SummaryCard";
import type { SessionView } from "@/lib/session/views";
import { BothTap, Caption, Working, type Act } from "./CoreBits";

// Screen 13 "Shared review" (spec §7.3 shared_review, DR2, DR3, T1). Both confirmed
// summaries (with a content-free "edited" marker), then agree / differ /
// misunderstandings. No verdict. "Something's missing" takes only this partner back.
export function SharedReview({ view, act }: { view: SessionView; act: Act }) {
  const p = view.partner;
  const sv = view.shared;
  const [busy, setBusy] = useState(false);
  const run = async (body: object) => {
    setBusy(true);
    await act(body);
    setBusy(false);
  };

  if (!sv) return <Working title="Putting the shared view together…" />;

  const card = (role: "A" | "B") => {
    const s = sv[role];
    return (
      <SummaryCard owner={role} overline={`${s.label.toUpperCase()} · CONFIRMED`} editedBy={s.edited ? s.label : undefined}>
        {s.text}
      </SummaryCard>
    );
  };

  return (
    <>
      <div className="flex flex-col gap-3">
        <h1 className="text-title text-ink">How you each see it</h1>
        <p className="text-body text-ink-2">You both confirmed these summaries. Nothing else you wrote is shared.</p>
      </div>
      {card("A")}
      {card("B")}
      {sv.agree.length > 0 && <InsightBlock tone="agree" title="Where you agree" items={sv.agree} />}
      {sv.differ.length > 0 && <InsightBlock tone="differ" title="Where you differ" items={sv.differ} />}
      {sv.misunderstandings.length > 0 && (
        <InsightBlock
          tone="misunderstanding"
          title={sv.misunderstandings.length > 1 ? "Possible misunderstandings" : "A possible misunderstanding"}
          items={sv.misunderstandings}
        />
      )}

      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 lg:p-6" aria-live="polite">
        {!view.me.fair ? (
          <>
            <h2 className="text-heading text-ink">Does this feel fair to both of you?</h2>
            <Button onClick={() => run({ type: "fair" })} disabled={busy}>
              This is fair
            </Button>
            <Button variant="secondary" onClick={() => run({ type: "missing" })} disabled={busy}>
              Something&apos;s missing
            </Button>
            <p className="text-small text-ink-3">&ldquo;Something&apos;s missing&rdquo; takes only you back to your own summary.</p>
          </>
        ) : p.fair ? (
          <>
            <div className="flex flex-col gap-1">
              <h2 className="text-heading text-ink">You both said this feels fair</h2>
              <p className="text-small text-ink-2">What would help now? Either of you can choose.</p>
            </div>
            <BothTap
              title="Want a few ideas from the AI?"
              label="Show options"
              mine={view.me.wantsOptions}
              theirs={p.wantsOptions}
              partnerLabel={p.label}
              onTap={() => run({ type: "want_options" })}
              busy={busy}
            />
            <Button onClick={() => run({ type: "write_plan" })} disabled={busy}>
              Write our own plan
            </Button>
            <Button variant="ghost" onClick={() => run({ type: "take_it_from_here" })} disabled={busy}>
              We&apos;ll take it from here
            </Button>
          </>
        ) : (
          <>
            <h2 className="text-heading text-ink">You said this feels fair</h2>
            <p className="text-small text-ink-2">
              Waiting for {p.label}. If they feel something&apos;s missing, they&apos;ll fix their own summary first.
            </p>
          </>
        )}
      </div>

      <PartnerStatusRow
        partner={p}
        text={p.fair ? `${p.label} said this feels fair` : `${p.label} hasn't answered yet`}
        chip={p.fair ? "Fair" : "Reading"}
        chipTone={p.fair ? "OK" : "Neutral"}
      />
      {!view.me.fair && <Caption>No one is right or wrong here. This is just how you each see it.</Caption>}
    </>
  );
}
