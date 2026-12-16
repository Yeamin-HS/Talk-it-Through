"use client";

import { ButtonLink } from "@/components/ui/Button";
import { Note } from "@/components/ui/Note";
import type { SessionView } from "@/lib/session/views";
import { ChoiceNote } from "./CoreBits";

// wrap_up until M9 builds screen 16 (save / forget / delete, the anti-dependency
// note and the micro-survey). Shows how you got here and the agreed plan.
export function WrapUpSoon({ view }: { view: SessionView }) {
  const agreed = view.me.planAgreed && view.partner.planAgreed && view.plan?.text;
  return (
    <>
      <h1 className="text-title text-ink">Before you go</h1>
      {agreed ? (
        <section className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4">
          <p className="text-overline text-ok">YOUR PLAN · YOU BOTH AGREED</p>
          <p className="whitespace-pre-line text-body text-ink">{view.plan!.text}</p>
        </section>
      ) : (
        <ChoiceNote view={view} />
      )}
      <Note tone="AI">
        Choosing what to save, deleting, and a short survey come next. For now nothing is kept: everything you wrote is
        deleted within 24 hours.
      </Note>
      <ButtonLink href="/home" variant="secondary">
        Back to home
      </ButtonLink>
    </>
  );
}
