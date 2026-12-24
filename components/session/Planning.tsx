"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Note } from "@/components/ui/Note";
import { PillButton } from "@/components/ui/PillButton";
import { TextArea } from "@/components/ui/TextArea";
import { merge3, shiftCaret } from "@/lib/merge";
import { PLAN_MAX } from "@/lib/session/machine";
import type { SessionView } from "@/lib/session/views";
import { AskForOptions, ChoiceNote, StatusCard, type Act } from "./CoreBits";

const SAVE_AFTER_MS = 500;

// Screen 15 "Planning" (spec §7.3 planning). The couple writes their own plan in one
// shared box; the AI only tidies the wording when asked. Both tap "We agree"; any
// change clears both agreements, so you always agree to the same text.
//
// Both can type at the same time. Each save names the revision (and text) it started
// from. When the partner's changes arrive, they are merged into what I'm typing if we
// changed different parts (lib/merge.ts; my caret stays where it was), and the server
// merges a stale save the same way. Only when we both changed the same words do I see
// their version, with mine one tap away.
export function Planning({ view, act }: { view: SessionView; act: Act }) {
  const p = view.partner;
  const plan = view.plan ?? { text: "", rev: 0, lastBy: null, tidied: false };
  const [draft, setDraftState] = useState(plan.text);
  const [base, setBase] = useState({ text: plan.text, rev: plan.rev }); // the server version my draft started from
  const [mine, setMine] = useState<string | null>(null); // my text, after a real clash with the partner's edit
  const [busy, setBusy] = useState<"save" | "tidy" | "agree" | null>(null);
  const [tidyBreak, setTidyBreak] = useState(false);
  const draftRef = useRef(plan.text);
  const sent = useRef<string | null>(null); // the text of my save in flight
  const box = useRef<HTMLTextAreaElement>(null);
  const caret = useRef<number | null>(null);
  const dirty = draft !== base.text;

  function setDraft(text: string) {
    draftRef.current = text;
    setDraftState(text);
  }

  // A newer revision arrived (the partner's edit, my own save's answer, or a tidy).
  useEffect(() => {
    if (busy === "save" || plan.rev <= base.rev) return; // wait for my save; ignore older answers
    const from = sent.current ?? base.text; // what my draft was based on, as the server saw it
    sent.current = null;
    const d = draftRef.current;
    let next = plan.text;
    let clash = false;
    if (d !== from) {
      const merged = merge3(from, d, plan.text);
      if (merged === null) {
        setMine(d); // we both changed the same words
        clash = true;
      } else next = merged;
    }
    // Replacing a textarea's value moves the caret to the end; keep it where I was typing.
    const el = box.current;
    if (!clash && next !== d && el && document.activeElement === el) {
      caret.current = shiftCaret(from, d, plan.text, el.selectionStart);
    }
    setBase({ text: plan.text, rev: plan.rev });
    setDraft(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- react to new revisions (and to my save finishing)
  }, [plan.rev, busy]);

  // Keep my caret where it was when the partner's text is merged in.
  useLayoutEffect(() => {
    if (caret.current === null || !box.current) return;
    box.current.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [draft]);

  // Save shortly after typing stops.
  useEffect(() => {
    if (!dirty || busy) return;
    const t = setTimeout(async () => {
      setBusy("save");
      sent.current = draft;
      if (!(await act({ type: "plan_edit", text: draft, rev: base.rev, base: base.text }))) sent.current = null;
      setBusy(null);
    }, SAVE_AFTER_MS);
    return () => clearTimeout(t);
  }, [draft, dirty, base, busy, act]);

  function type(text: string) {
    setDraft(text);
  }

  async function tidy() {
    setBusy("tidy");
    setTidyBreak(false);
    await act({ type: "plan_tidy", rev: plan.rev }, { report: (status) => setTidyBreak(status === 503) });
    setBusy(null);
  }

  async function agree() {
    setBusy("agree");
    await act({ type: "plan_agree", rev: plan.rev });
    setBusy(null);
  }

  const settled = !dirty && busy !== "save" && draft === plan.text;
  const who = plan.lastBy === "partner" ? p.label : "you";
  const lastChange =
    busy === "save" || dirty
      ? "Saving…"
      : plan.lastBy && plan.tidied
        ? `Wording tidied by the AI (asked by ${who}).`
        : plan.lastBy
          ? `Last change by ${who}.`
          : null;

  return (
    <>
      <div className="flex flex-col gap-3">
        <h1 className="text-title text-ink">Write your plan together</h1>
        <p className="text-body text-ink-2">You both see and can edit this plan. The AI only tidies the wording if you ask.</p>
      </div>
      <ChoiceNote view={view} />

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <label htmlFor="our-plan" className="text-label text-ink">
            Our plan
          </label>
          <Chip tone="OK" dot={false}>
            Shared
          </Chip>
        </div>
        <TextArea
          id="our-plan"
          ref={box}
          shared
          value={draft}
          onChange={(e) => type(e.target.value)}
          readOnly={busy === "tidy"}
          maxLength={PLAN_MAX}
          minHeight={150}
          placeholder={"1. …\n2. …"}
        />
        {lastChange && (
          <p className="text-small text-ink-3" aria-live="polite">
            {lastChange}
          </p>
        )}
      </div>

      {mine !== null && (
        <div className="flex flex-col gap-2">
          <Note tone="Info" role="status">
            {p.label} changed the plan while you were typing. This is the latest version.
          </Note>
          <div className="flex gap-3">
            <Button
              variant="secondary"
              onClick={() => {
                setDraft(mine);
                setMine(null);
              }}
            >
              Use my version
            </Button>
            <Button variant="ghost" onClick={() => setMine(null)}>
              Keep theirs
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <PillButton variant="ai" icon="sparkle-24-ink" loading={busy === "tidy"} onClick={tidy} disabled={!settled || !plan.text.trim() || !!busy}>
          {busy === "tidy" ? "Tidying…" : "Tidy the wording"}
        </PillButton>
      </div>
      {tidyBreak && (
        <Note tone="Info" role="status">
          The assistant needs a short break. Your plan is saved; try tidying again in a minute.
        </Note>
      )}

      <AskForOptions view={view} act={act} note="Your plan stays as it is. You come back to it after the options." />

      <StatusCard
        view={view}
        mine={view.me.planAgreed ? ["Agreed", "OK"] : ["Reading", "Neutral"]}
        theirs={p.planAgreed ? ["Agreed", "OK"] : ["Reading", "Neutral"]}
      />
      <Button onClick={agree} disabled={!settled || !plan.text.trim() || view.me.planAgreed || !!busy}>
        {view.me.planAgreed ? `Waiting for ${p.label} to agree` : "We agree"}
      </Button>
      <Button variant="ghost" onClick={() => act({ type: "skip_plan" })} disabled={!!busy}>
        Skip the plan
      </Button>
      <p className="text-center text-small text-ink-3">Any change to the plan clears both agreements, so you always agree to the same words.</p>
    </>
  );
}
