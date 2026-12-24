"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Note } from "@/components/ui/Note";
import type { OptionOut, SuggestionOut } from "@/lib/llm/schemas";
import type { SessionView } from "@/lib/session/views";
import { BothTap, Working, type Act } from "./CoreBits";

// Screen 14 "Options" (spec §7.3 options_shown / recommendation_shown, DR3, T2, G11).
// Only reached when both asked. 2–3 unranked ideas, each with why it might help and
// what it asks of each partner. One suggestion only if both tap "Suggest one".
export function Options({ view, act }: { view: SessionView; act: Act }) {
  const p = view.partner;
  const [busy, setBusy] = useState(false);
  const run = async (body: object) => {
    setBusy(true);
    await act(body);
    setBusy(false);
  };
  const name = (role: "A" | "B") => (role === view.me.role ? view.me.label : p.label);

  if (!view.options) {
    return (
      <>
        <h1 className="text-title text-ink">Some options to consider</h1>
        <Working title="You both asked for options. Finding a few ideas…" body="Ideas, not verdicts: no option says who is right." />
      </>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-3">
        <h1 className="text-title text-ink">Some options to consider</h1>
        <div className="flex flex-wrap gap-2">
          <Chip tone="OK">You both asked for options</Chip>
          <Chip tone="Neutral" dot={false}>
            In no particular order
          </Chip>
        </div>
      </div>

      {view.options.list.map((o) => (
        <OptionCard key={o.title} option={o} nameA={name("A")} nameB={name("B")} />
      ))}
      <Note tone="AI">The AI never picks who is right. These are ideas, not verdicts.</Note>

      {view.state === "recommendation_shown" ? (
        view.options.suggestion ? (
          <SuggestionCard s={view.options.suggestion} />
        ) : (
          <Working title="You both asked. Choosing one to suggest…" />
        )
      ) : (
        <BothTap
          title="Want the AI to suggest one?"
          label="Suggest one"
          mine={view.me.wantsSuggestion}
          theirs={p.wantsSuggestion}
          partnerLabel={p.label}
          onTap={() => run({ type: "want_suggestion" })}
          busy={busy}
        />
      )}

      <Button onClick={() => run({ type: "write_plan" })} disabled={busy}>
        {view.choice ? "Back to our plan" : "Write our own plan"}
      </Button>
      {view.topicType === "plan" && !view.choice && (
        <Button variant="secondary" onClick={() => run({ type: "use_suggested_plan" })} disabled={busy}>
          Use the starting point as our plan
        </Button>
      )}
      <Button variant="ghost" onClick={() => run({ type: "take_it_from_here" })} disabled={busy}>
        We&apos;ll take it from here
      </Button>
    </>
  );
}

export function OptionCard({ option, nameA, nameB }: { option: OptionOut; nameA: string; nameB: string }) {
  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 lg:p-5">
      <h2 className="text-heading text-ink">{option.title}</h2>
      <div className="flex flex-col gap-1">
        <p className="text-overline text-ink-3">WHY IT MIGHT HELP</p>
        <p className="text-body text-ink-2">{option.why}</p>
      </div>
      <div className="flex flex-col gap-0.5 rounded-xl bg-a-soft px-4 py-3">
        <p className="text-small text-a-ink">Asks of {nameA}</p>
        <p className="text-small text-ink">{option.asksOfA}</p>
      </div>
      <div className="flex flex-col gap-0.5 rounded-xl bg-b-soft px-4 py-3">
        <p className="text-small text-b-ink">Asks of {nameB}</p>
        <p className="text-small text-ink">{option.asksOfB}</p>
      </div>
    </article>
  );
}

/** The single suggestion (both asked, T2). No Figma frame: an AI-toned card. */
export function SuggestionCard({ s }: { s: SuggestionOut }) {
  return (
    <section aria-label="Suggestion" className="flex flex-col gap-3 rounded-2xl bg-ai-soft p-4 lg:p-5">
      <p className="text-overline text-ai-ink">A SUGGESTION, IF IT HELPS</p>
      <p className="text-body font-medium text-ink">{s.suggestion}</p>
      <div className="flex flex-col gap-1">
        <p className="text-overline text-ai-ink">WHY</p>
        <p className="text-small text-ink">{s.reasoning}</p>
      </div>
      <div className="flex flex-col gap-1">
        <p className="text-overline text-ai-ink">KEEP IN MIND</p>
        <p className="text-small text-ink">{s.caveats}</p>
      </div>
      <p className="text-small text-ai-ink">You don&apos;t have to follow it. It&apos;s not about who is right.</p>
    </section>
  );
}
