"use client";

import { useState } from "react";
import { AiMessage } from "@/components/ui/AiMessage";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Note } from "@/components/ui/Note";
import { PartnerStatusRow } from "@/components/ui/PartnerStatusRow";
import { PillButton } from "@/components/ui/PillButton";
import { TextArea } from "@/components/ui/TextArea";
import { ANSWER_MAX } from "@/lib/session/machine";
import type { SessionView } from "@/lib/session/views";
import { Working, type Act } from "./CoreBits";

// Screen 09 "Clarifying question" (spec §7.3 clarifying, DR2, G10). 1–2 private
// questions; answer or skip each. Quick replies fill in a short answer.
export function Clarifying({ view, act }: { view: SessionView; act: Act }) {
  const p = view.partner;
  const qs = view.me.questions ?? [];
  const i = view.me.answered;
  const q = qs[i];
  const [reply, setReply] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const partnerRow = (
    <PartnerStatusRow
      partner={p}
      text={p.clarified ? `${p.label} is done with their questions` : `${p.label} is answering a question`}
      chip={p.clarified ? "Done" : "Answering"}
      chipTone={p.clarified ? "OK" : "Neutral"}
    />
  );

  if (view.me.clarified || !q) {
    return (
      <>
        <h1 className="text-title text-ink">Thanks, that helps</h1>
        <Working
          title="I'm writing a summary of your side."
          body={p.clarified ? "It'll be ready in a moment." : `You'll see it when ${p.label} has finished too, so you both move on together.`}
        />
        {partnerRow}
      </>
    );
  }

  async function send(skip: boolean) {
    const answer = [reply, text.trim()].filter(Boolean).join(". ");
    setBusy(true);
    const ok = await act({ type: "answer", index: i, text: skip ? null : answer.slice(0, ANSWER_MAX) });
    setBusy(false);
    if (ok) {
      setReply(null);
      setText("");
    }
  }

  return (
    <>
      <AiMessage>
        <p className="text-small text-ink">
          Thanks, {view.me.label}. {qs.length > 1 ? "A couple of questions" : "One question"} so I get it right:
        </p>
        <p className="mt-1 text-[18px] leading-[26px] font-medium text-ink">{q.text}</p>
      </AiMessage>
      <div>
        <Chip tone="AI">
          Question {i + 1} of {qs.length}
        </Chip>
      </div>
      {q.replies.length > 0 && (
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Quick replies">
          {q.replies.map((r) => (
            <PillButton
              key={r}
              role="radio"
              aria-checked={reply === r}
              variant={reply === r ? "selected" : "secondary"}
              onClick={() => setReply(reply === r ? null : r)}
            >
              {r}
            </PillButton>
          ))}
        </div>
      )}
      <TextArea
        aria-label="Your answer"
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={ANSWER_MAX}
        minHeight={96}
        placeholder={q.replies.length ? "Add more in your own words (optional)" : "Answer in your own words"}
      />
      <Button onClick={() => send(false)} disabled={busy || (!reply && !text.trim())}>
        Send answer
      </Button>
      <Button variant="ghost" onClick={() => send(true)} disabled={busy}>
        Skip this question
      </Button>
      <Note tone="AI">I ask before summarising so I don&apos;t guess what you mean.</Note>
      {partnerRow}
    </>
  );
}
