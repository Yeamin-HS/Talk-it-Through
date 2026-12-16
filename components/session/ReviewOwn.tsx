"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { MaskIcon } from "@/components/ui/Icon";
import { Note } from "@/components/ui/Note";
import { PartnerStatusRow } from "@/components/ui/PartnerStatusRow";
import { Sheet } from "@/components/ui/Sheet";
import { SummaryCard } from "@/components/ui/SummaryCard";
import { TextArea } from "@/components/ui/TextArea";
import { ANSWER_MAX, SUMMARY_MAX } from "@/lib/session/machine";
import type { SessionView } from "@/lib/session/views";
import { Caption, StatusCard, Working, type Act } from "./CoreBits";

// Screens 10–12 (spec §7.3 reviewing_own, DR2, T1). The summary is private to its
// author until both confirm. Corrections stay private; the partner only ever sees
// a content-free "edited" marker.
export function ReviewOwn({ view, act }: { view: SessionView; act: Act }) {
  const p = view.partner;
  const me = view.me;
  const [editing, setEditing] = useState<string | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (body: object) => {
    setBusy(true);
    const ok = await act(body);
    setBusy(false);
    return ok;
  };

  const partnerRow = (
    <PartnerStatusRow
      partner={p}
      text={p.confirmed ? `${p.label} has confirmed their summary` : `${p.label} is checking their own summary`}
      chip={p.confirmed ? "Confirmed" : "Reviewing"}
      chipTone={p.confirmed ? "OK" : "Neutral"}
    />
  );

  if (me.confirmed) return <ConfirmGate view={view} onChange={() => run({ type: "reopen" })} busy={busy} />;

  if (!me.summary || me.rewriting) {
    return (
      <>
        <h1 className="text-title text-ink">Here&apos;s how I understood you</h1>
        <Working
          title={me.rewriting ? "Rewriting your summary with what you told me…" : "Writing your summary…"}
          body="Only you will see it until you confirm it."
        />
        {partnerRow}
      </>
    );
  }

  const s = me.summary;
  return (
    <>
      <div className="flex flex-col gap-3">
        <h1 className="text-title text-ink">Here&apos;s how I understood you</h1>
        <p className="text-body text-ink-2">Only you see this until you confirm it.</p>
      </div>

      {editing === null ? (
        <SummaryCard owner={me.role} overline={s.edited ? "YOUR SIDE · EDITED" : "YOUR SIDE · DRAFT"} feelings={s.feelings} needs={s.needs}>
          {s.text}
        </SummaryCard>
      ) : (
        <>
          <TextArea
            label="Your summary, in your words"
            value={editing}
            onChange={(e) => setEditing(e.target.value)}
            maxLength={SUMMARY_MAX}
            minHeight={150}
          />
          <Note tone="Private">
            Your edit stays private until you confirm. {p.label} will see your confirmed summary with an
            &ldquo;edited&rdquo; marker, never what you changed.
          </Note>
          <Button
            disabled={busy || !editing.trim()}
            onClick={async () => (await run({ type: "edit", text: editing.trim() })) && setEditing(null)}
          >
            Save my changes
          </Button>
          <Button variant="ghost" onClick={() => setEditing(null)} disabled={busy}>
            Cancel
          </Button>
        </>
      )}

      {editing === null && (
        <>
          <Note tone="AI" />
          <Button onClick={() => run({ type: "accept" })} disabled={busy}>
            Yes, this is me
          </Button>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={() => setEditing(s.text)} disabled={busy}>
              Edit myself
            </Button>
            <Button variant="secondary" onClick={() => setExplaining(true)} disabled={busy}>
              Explain to the AI
            </Button>
          </div>
        </>
      )}
      {partnerRow}

      <ExplainSheet
        open={explaining}
        partnerLabel={p.label}
        onClose={() => setExplaining(false)}
        onSend={async (text, reasons) => {
          if (await run({ type: "explain", text, reasons })) setExplaining(false);
        }}
      />
    </>
  );
}

const REASONS = [
  { id: "too_strong", label: "Too strong" },
  { id: "missed_something", label: "Missed something" },
  { id: "wrong_feeling", label: "Wrong feeling" },
] as const;

/** Screen 11 "Explain to the AI" (bottom sheet; a 520 modal on web). */
function ExplainSheet({
  open,
  partnerLabel,
  onClose,
  onSend,
}: {
  open: boolean;
  partnerLabel: string;
  onClose: () => void;
  onSend: (text: string, reasons: string[]) => Promise<void>;
}) {
  const [reasons, setReasons] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const toggle = (id: string) => setReasons((r) => (r.includes(id) ? r.filter((x) => x !== id) : [...r, id]));

  return (
    <Sheet open={open} onClose={onClose} label="Explain to the AI">
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <h2 className="text-title text-ink">What did I get wrong?</h2>
          <p className="text-body text-ink-2">Tell me in your own words and I&apos;ll rewrite your summary.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {REASONS.map((r) => {
            const on = reasons.includes(r.id);
            return (
              <button
                key={r.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(r.id)}
                className={`h-11 rounded-full border px-4 text-small ${on ? "border-a bg-a-soft text-a-ink" : "border-border bg-surface text-ink-2"}`}
              >
                {r.label}
              </button>
            );
          })}
        </div>
        <TextArea aria-label="What I got wrong" value={text} onChange={(e) => setText(e.target.value)} maxLength={ANSWER_MAX} minHeight={110} />
        <Note tone="Private">Your correction stays private. {partnerLabel} will only see that your summary was edited.</Note>
        <Button
          disabled={busy || !text.trim()}
          onClick={async () => {
            setBusy(true);
            await onSend(text.trim(), reasons);
            setBusy(false);
            setText("");
            setReasons([]);
          }}
        >
          Rewrite my summary
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </Sheet>
  );
}

/** Screen 12 "Confirm gate": nothing is shared until both confirm (DR2). */
function ConfirmGate({ view, onChange, busy }: { view: SessionView; onChange: () => void; busy: boolean }) {
  const p = view.partner;
  return (
    <div className="flex flex-col items-center gap-5 text-center">
      <span className="flex size-16 items-center justify-center rounded-full bg-ok-soft text-ok" aria-hidden>
        <MaskIcon name="check-24-ink" size={30} />
      </span>
      <div className="flex flex-col gap-2">
        <h1 className="text-title text-ink">Your summary is confirmed</h1>
        <p className="text-body text-ink-2">
          {p.confirmed
            ? "You've both confirmed. I'm putting the shared view together now."
            : `Waiting for ${p.label} to confirm their summary. The shared view opens only when you've both confirmed, so no one sees anything early.`}
        </p>
      </div>
      <StatusCard view={view} mine={["Confirmed", "OK"]} theirs={p.confirmed ? ["Confirmed", "OK"] : ["Reviewing", "Neutral"]} />
      {p.confirmed ? (
        <div className="w-full text-left">
          <Working title="Finding where you agree and where you differ…" />
        </div>
      ) : (
        <>
          <div className="flex w-full flex-col gap-1 rounded-2xl bg-surface-2 p-4 text-left">
            <p className="text-body font-medium text-ink">While you wait</p>
            <p className="text-small text-ink-2">Take a slow breath. There&apos;s no rush, and nothing has been shared yet.</p>
          </div>
          <Button variant="ghost" onClick={onChange} disabled={busy}>
            Change my summary
          </Button>
          <Caption>We&apos;ll move on by ourselves when {p.label} confirms.</Caption>
        </>
      )}
    </div>
  );
}
