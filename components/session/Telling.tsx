"use client";

import { useEffect, useState } from "react";
import { AiMessage } from "@/components/ui/AiMessage";
import { Button } from "@/components/ui/Button";
import { Note } from "@/components/ui/Note";
import { PartnerStatusRow } from "@/components/ui/PartnerStatusRow";
import { PillButton } from "@/components/ui/PillButton";
import { TextArea } from "@/components/ui/TextArea";
import { SIDE_MAX } from "@/lib/session/machine";
import type { SessionView } from "@/lib/session/views";
import { Caption, Working, type Act } from "./CoreBits";

// Screen 08 "Tell your side" (spec §7.3 telling, DR1, DR2). Private: nothing goes
// to the partner. The draft is kept in this tab only (sessionStorage), never on the server.
export function Telling({ view, act }: { view: SessionView; act: Act }) {
  const p = view.partner;
  const key = `tit-draft-${view.id}`;
  const [text, setText] = useState("");
  const [undo, setUndo] = useState<string | null>(null);
  const [assist, setAssist] = useState<"idle" | "busy" | "break">("idle");
  const [busy, setBusy] = useState(false);

  useEffect(() => setText(sessionStorage.getItem(key) ?? ""), [key]);
  function change(t: string) {
    setText(t);
    setUndo(null);
    sessionStorage.setItem(key, t);
  }

  async function putIntoWords() {
    setAssist("busy");
    const res = await fetch(`/api/session/${view.id}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "put_into_words", text }),
    }).catch(() => null);
    if (res?.ok) {
      const { rewritten } = await res.json();
      const before = text;
      change(rewritten);
      setUndo(before);
      setAssist("idle");
    } else setAssist("break");
  }

  async function share() {
    setBusy(true);
    if (await act({ type: "submit_side", text })) sessionStorage.removeItem(key);
    setBusy(false);
  }

  const partnerRow = (
    <PartnerStatusRow
      partner={p}
      text={p.submitted ? `${p.label} has shared their side` : `${p.label} is still writing their side`}
      chip={p.submitted ? "Shared" : "Writing"}
      chipTone={p.submitted ? "OK" : "Neutral"}
    />
  );

  if (view.me.submitted) {
    return (
      <>
        <h1 className="text-title text-ink">Your side is with the AI</h1>
        {p.submitted ? (
          <Working title="You've both shared. I'm reading your side now." body="I may ask you a question before I summarise it." />
        ) : (
          <Note tone="Info" role="status">
            Waiting for {p.label} to share their side. The AI won&apos;t say anything until you&apos;ve both shared.
          </Note>
        )}
        {partnerRow}
        <Note tone="Private">Nothing you wrote goes to {p.label}. The AI summarises it back to you first.</Note>
      </>
    );
  }

  return (
    <>
      <h1 className="hidden text-title text-ink lg:block">Your side</h1>
      <div className="lg:hidden">
        <Note tone="Private" />
      </div>
      <AiMessage>
        Tell me what&apos;s on your mind, in your own words. Bangla, English or Banglish are all fine. Take your time.
      </AiMessage>
      <TextArea
        label="Your side"
        value={text}
        onChange={(e) => change(e.target.value)}
        maxLength={SIDE_MAX}
        minHeight={150}
        placeholder="What happened, how it felt, what you need…"
      />
      <div className="flex flex-wrap gap-3">
        <PillButton variant="ai" icon="sparkle-24-ink" onClick={putIntoWords} disabled={!text.trim() || assist === "busy" || busy}>
          {assist === "busy" ? "Rewording…" : "Help me put this into words"}
        </PillButton>
      </div>
      {undo !== null && (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <Note tone="AI">I reworded your draft gently. Change anything you like; it&apos;s still yours.</Note>
          </div>
          <button type="button" onClick={() => change(undo)} className="h-11 shrink-0 px-2 text-label text-ink-2">
            Undo
          </button>
        </div>
      )}
      {assist === "break" && (
        <Note tone="Info" role="status">
          The assistant needs a short break. Your draft is still here; try again in a minute.
        </Note>
      )}
      {partnerRow}
      <Button onClick={share} disabled={!text.trim() || busy || assist === "busy"}>
        Share my side with the AI
      </Button>
      <Caption>Nothing goes to {p.label}. The AI summarises it back to you first.</Caption>
    </>
  );
}
