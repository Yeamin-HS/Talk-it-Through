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
import { OptionCard, SuggestionCard } from "./Options";

// A session both partners chose to keep (M9, spec §7.3 wrap_up, §8.4, T5). Retells it in
// four numbered parts, in the order it happened: each side, what they found together, the
// options, and what they decided. Only what both already saw (§8.3). Either partner can "Forget this" (memory off) or
// delete it for themselves; "Delete for both" needs both taps. Each is told of the
// other's changes (G18). No Figma frame: built from the shared-review components.
type Part = { id: string; title: string; about: string; body: React.ReactNode };

function savedParts(view: SessionView): Part[] {
  const { shared: sv, ideas, options, plan } = view;
  const name = (role: "A" | "B") => (role === view.me.role ? view.me.label : view.partner.label);
  const empty = (text: string) => <p className="rounded-2xl bg-surface-2 p-4 text-body text-ink-2">{text}</p>;
  const parts: Part[] = [];

  if (sv) {
    parts.push({
      id: "sides",
      title: "How you each saw it",
      about: "The summaries you each checked and confirmed.",
      body: (
        <div className="grid gap-4 lg:grid-cols-2">
          {(["A", "B"] as const).map((role) => (
            <SummaryCard key={role} owner={role} overline={`${sv[role].label.toUpperCase()} · CONFIRMED`} editedBy={sv[role].edited ? sv[role].label : undefined}>
              {sv[role].text}
            </SummaryCard>
          ))}
        </div>
      ),
    });
    const found = sv.agree.length + sv.differ.length + sv.misunderstandings.length > 0;
    parts.push({
      id: "together",
      title: "What you found together",
      about: "Where you agree, where you differ, and what may have been misheard.",
      body: found ? (
        <div className="flex flex-col gap-4">
          {sv.agree.length > 0 && <InsightBlock tone="agree" title="Where you agree" items={sv.agree} />}
          {sv.differ.length > 0 && <InsightBlock tone="differ" title="Where you differ" items={sv.differ} />}
          {sv.misunderstandings.length > 0 && (
            <InsightBlock
              tone="misunderstanding"
              title={sv.misunderstandings.length > 1 ? "Possible misunderstandings" : "A possible misunderstanding"}
              items={sv.misunderstandings}
            />
          )}
        </div>
      ) : (
        empty("Nothing was listed here.")
      ),
    });
  } else if (ideas) {
    parts.push({
      id: "together",
      title: "Where your ideas met",
      about: "What you both listed, what only one of you listed, and a starting point.",
      body: (
        <div className="flex flex-col gap-4">
          {ideas.overlaps.length > 0 && <InsightBlock tone="agree" title="You both listed" items={ideas.overlaps} />}
          {ideas.differences.length > 0 && (
            <InsightBlock tone="differ" title="Only one of you listed" items={ideas.differences.map((d) => `${d.idea} (${d.label})`)} />
          )}
          <InsightBlock tone="misunderstanding" title="The facilitator's starting point" items={[ideas.suggestedPlan]} />
        </div>
      ),
    });
  }

  parts.push({
    id: "options",
    title: "Options you looked at",
    about: "Ideas from the facilitator, in no particular order. Never a verdict.",
    body: options?.list.length ? (
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 lg:grid-cols-2">
          {options.list.map((o) => (
            <OptionCard key={o.title} option={o} nameA={name("A")} nameB={name("B")} />
          ))}
        </div>
        {options.suggestion && <SuggestionCard s={options.suggestion} />}
      </div>
    ) : (
      empty(view.optionsReady ? "The options from this session weren't kept." : "You didn't ask for options in this session.")
    ),
  });

  const agreed = view.me.planAgreed && view.partner.planAgreed;
  parts.push({
    id: "plan",
    title: "What you decided",
    about: "The plan in your own words.",
    body: plan?.text.trim() ? (
      <div className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4">
        <p className={`text-overline ${agreed ? "text-ok" : "text-ink-3"}`}>{agreed ? "YOUR PLAN · YOU BOTH AGREED" : "YOUR PLAN · NOT AGREED YET"}</p>
        <p className="whitespace-pre-line text-body text-ink">{plan.text}</p>
      </div>
    ) : (
      empty("You didn't write a plan this time. That's okay.")
    ),
  });
  return parts;
}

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
  const notices = [
    saved.forgotBy === "partner" && `${p.label} turned off “Remember for next time”. The save itself stays.`,
    p.deletedForMe && `${p.label} removed this from their list. It's deleted once you remove it too.`,
    p.deleteBoth && !view.me.deleteBoth && `${p.label} asked to delete this for both of you (1 of 2).`,
  ].filter(Boolean) as string[];
  const parts = savedParts(view);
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

      <nav aria-label="In this session" className="flex flex-wrap gap-2">
        {parts.map((x, n) => (
          <a key={x.id} href={`#${x.id}`} className="rounded-full border border-border bg-surface px-3.5 py-2 text-small font-semibold text-ink">
            {n + 1}. {x.title}
          </a>
        ))}
      </nav>
      {parts.map((x, n) => (
        <section key={x.id} id={x.id} aria-labelledby={`${x.id}-title`} className="flex scroll-mt-24 flex-col gap-4 border-t border-border pt-5">
          <div className="flex items-start gap-3">
            <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-a text-small text-white">
              {n + 1}
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2 id={`${x.id}-title`} className="text-heading text-ink">{x.title}</h2>
              <p className="text-small text-ink-2">{x.about}</p>
            </div>
          </div>
          {x.body}
        </section>
      ))}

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
