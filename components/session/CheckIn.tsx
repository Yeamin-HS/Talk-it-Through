"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { MaskIcon } from "@/components/ui/Icon";
import { Note } from "@/components/ui/Note";
import { PartnerStatusRow } from "@/components/ui/PartnerStatusRow";
import { HIGH_TENSION } from "@/lib/session/machine";
import type { SessionView } from "@/lib/session/views";

const SCALE = ["Calm", "Okay", "Uneasy", "Tense", "Very tense"];

// Screen 07 "Calm-first check-in" (DESIGN.md §4, spec §7.3 check_in, DR5).
// The rating is private: the partner only sees "has checked in".
export function CheckIn({
  view,
  act,
}: {
  view: SessionView;
  act: (body: object) => Promise<boolean>;
}) {
  const submitted = view.me.checkIn;
  const [rating, setRating] = useState<number | null>(submitted);
  const [busy, setBusy] = useState(false);
  const p = view.partner;

  async function send(cooldown: boolean) {
    if (!rating) return;
    setBusy(true);
    await act({ type: "check_in", rating, cooldown });
    setBusy(false);
  }

  return (
    <>
      <div className="flex flex-col gap-3">
        <h1 className="text-title text-ink">Before you start, how are you feeling right now?</h1>
        <p className="text-body text-ink-2">
          Only you see your answer. It helps us suggest a pause if things feel heavy.
        </p>
      </div>

      <div role="radiogroup" aria-label="How are you feeling?" className="flex justify-between gap-2">
        {SCALE.map((label, i) => {
          const n = i + 1;
          const on = rating === n;
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={`${n}, ${label}`}
              disabled={submitted !== null}
              onClick={() => setRating(n)}
              className="flex w-14 flex-col items-center gap-2 disabled:cursor-default"
            >
              <span
                className={`flex size-14 items-center justify-center rounded-[14px] text-heading ${
                  on ? "bg-action text-action-ink" : "border border-border bg-surface text-ink"
                }`}
              >
                {n}
              </span>
              <span className={`whitespace-nowrap text-[13px] leading-[18px] ${on ? "font-semibold text-ink" : "text-ink-3"}`}>
                {label}
              </span>
            </button>
          );
        })}
      </div>

      {submitted === null && rating !== null && rating >= HIGH_TENSION && (
        <div className="flex flex-col gap-4 rounded-2xl bg-ai-soft p-4">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface text-ai-ink">
              <MaskIcon name="wind-24-ink" size={20} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col text-ai-ink">
              <p className="text-body font-medium">Feeling tense? Take 2 minutes first</p>
              <p className="text-small">A short breathing pause often helps. {p.label} will pause with you.</p>
            </div>
          </div>
          <Button variant="secondary" onClick={() => send(true)} disabled={busy}>
            Start a 2-minute cool-down
          </Button>
        </div>
      )}

      <PartnerStatusRow
        partner={p}
        text={p.checkedIn ? `${p.label} has checked in` : `${p.label} is checking in`}
        chip={p.checkedIn ? "Done" : "Checking in"}
        chipTone={p.checkedIn ? "OK" : "Neutral"}
      />

      {submitted === null ? (
        <Button onClick={() => send(false)} disabled={!rating || busy}>
          Continue
        </Button>
      ) : (
        <Note tone="Info" role="status">
          Waiting for {p.label} to check in. You&apos;ll both move on together.
        </Note>
      )}
    </>
  );
}
