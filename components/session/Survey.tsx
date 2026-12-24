"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { TextArea } from "@/components/ui/TextArea";
import type { SessionView } from "@/lib/session/views";
import type { Act } from "./CoreBits";

// Screen 17 "Micro-survey" (spec §11, RQ3): after Finish, each partner on their own,
// under 30 seconds. The answers go to the research team only; the partner never sees
// them. Submit → Home (no Skip, at the team's request 2026-12-24). The ratings and the
// optional comment are stored in `surveys` (no TTL) and exported as CSV (lib/research/export.ts).
const STATEMENTS = [
  "The summary of my side was accurate.",
  "The shared summary was fair to both of us.",
  "This session helped us understand each other.",
  "The app was easy to use.",
  "The app worked reliably.",
];
const COMMENT_MAX = 500;

export function Survey({ view, act }: { view: SessionView; act: Act }) {
  const router = useRouter();
  const [answers, setAnswers] = useState<(number | null)[]>(STATEMENTS.map(() => null));
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const complete = answers.every((a) => a !== null);

  async function send(body: object) {
    setBusy(true);
    if (await act(body)) return router.push("/home");
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-heading text-ink lg:hidden">Quick check</p>
      <div className="flex flex-col gap-3">
        <p className="text-overline text-ink-3">UNDER 30 SECONDS</p>
        <h1 className="text-title text-ink">How did this session go?</h1>
        <p className="text-body text-ink-2">You each answer on your own. {view.partner.label} won&apos;t see your answers.</p>
      </div>

      {STATEMENTS.map((text, q) => (
        <fieldset key={text} className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4" disabled={busy}>
          <legend className="sr-only">{text}</legend>
          <p aria-hidden className="text-body text-ink">{text}</p>
          <div role="radiogroup" aria-label={text} className="grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((n) => {
              const on = answers[q] === n;
              return (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={`${n} of 5`}
                  onClick={() => setAnswers((a) => a.map((v, i) => (i === q ? n : v)))}
                  className={`flex h-11 items-center justify-center rounded-full text-label ${
                    on ? "bg-action text-action-ink" : "border border-border bg-surface text-ink-2"
                  }`}
                >
                  {n}
                </button>
              );
            })}
          </div>
          <div className="flex justify-between text-small text-ink-3" aria-hidden>
            <span>Disagree</span>
            <span>Agree</span>
          </div>
        </fieldset>
      ))}

      <div className="flex flex-col gap-2">
        <TextArea
          label="Anything that felt off? (optional)"
          own={false}
          minHeight={96}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={COMMENT_MAX}
          placeholder="Type here…"
        />
        <p className="text-small text-ink-3">Only the research team reads this.</p>
      </div>

      <Button onClick={() => send({ type: "survey", answers, ...(comment.trim() && { comment: comment.trim() }) })} disabled={busy || !complete}>
        Submit
      </Button>
    </div>
  );
}
