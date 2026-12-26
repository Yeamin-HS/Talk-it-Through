"use client";

import { useState } from "react";
import { AiMessage } from "@/components/ui/AiMessage";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Note } from "@/components/ui/Note";
import { PartnerStatusRow } from "@/components/ui/PartnerStatusRow";
import { PillButton } from "@/components/ui/PillButton";
import { TextArea } from "@/components/ui/TextArea";
import { ANSWER_MAX, MORE_ROUNDS_MAX, QUESTION_ROUNDS } from "@/lib/session/machine";
import type { SessionView } from "@/lib/session/views";
import { BothTap, Working, type Act } from "./CoreBits";

// Screen 09 "Clarifying question" (spec §7.3 clarifying, DR2, G10). Up to 3
// private questions; answer or skip each. Quick replies fill in a short answer. Then
// both are offered 3 more, and after those 4 more (10 at most): only if both tap (T2);
// one "no" moves both on.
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

  async function decide(yes: boolean) {
    setBusy(true);
    await act({ type: "more_questions", yes });
    setBusy(false);
  }

  if (view.me.clarified) {
    const round = view.me.moreRounds + 1; // the round on offer
    const offer = round <= MORE_ROUNDS_MAX && view.me.wantsMore !== false;
    return (
      <>
        <h1 className="text-title text-ink">{qs.length ? "Thanks, that helps" : "Your side was clear to me"}</h1>
        {offer ? (
          <>
            <p className="text-body text-ink-2">
              I can ask each of you up to {QUESTION_ROUNDS[round]} more questions, so I understand you better before I write your
              summaries.{round === MORE_ROUNDS_MAX && " These would be the last ones."}
            </p>
            <BothTap
              title="Would you like more questions?"
              label="Ask us more questions"
              mine={!!view.me.wantsMore}
              theirs={p.wantsMore}
              partnerLabel={p.label}
              onTap={() => decide(true)}
              busy={busy}
            />
            <Button variant="ghost" onClick={() => decide(false)} disabled={busy}>
              Go to our summaries
            </Button>
            <Note tone="AI">
              I&apos;ll keep everything you&apos;ve told me in mind. If one of you would rather move on, you both go to your summaries.
            </Note>
          </>
        ) : (
          <p className="text-body text-ink-2">
            Your summary comes next. I&apos;ll write it when {p.label} has finished too, so you both move on together.
          </p>
        )}
        {partnerRow}
      </>
    );
  }

  if (!q) {
    return (
      <>
        <h1 className="text-title text-ink">You both asked for more</h1>
        <Working title="I'm thinking of a few more questions." body="I'm going back over what you wrote and your answers." />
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
          Thanks, {view.me.label}.{" "}
          {view.me.moreRounds ? "A little more, so I understand you better:" : `${qs.length > 1 ? "A few questions" : "One question"} so I get it right:`}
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
