"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Note } from "@/components/ui/Note";
import { PillButton } from "@/components/ui/PillButton";
import { TextArea } from "@/components/ui/TextArea";
import { PLAN_MAX } from "@/lib/session/machine";
import type { SessionView } from "@/lib/session/views";
import { ChoiceNote, StatusCard, type Act } from "./CoreBits";

const SAVE_AFTER_MS = 800;

// Screen 15 "Planning" (spec §7.3 planning). The couple writes their own plan in one
// shared box; the AI only tidies the wording when asked. Both tap "We agree"; any
// change clears both agreements, so you always agree to the same text.
//
// Edits are saved with the plan's revision. If the partner saved in between, the
// server refuses (409); we then show their version and keep yours one tap away.
export function Planning({ view, act }: { view: SessionView; act: Act }) {
  const p = view.partner;
  const plan = view.plan ?? { text: "", rev: 0, lastBy: null, tidied: false };
  const [draft, setDraft] = useState(plan.text);
  const [base, setBase] = useState(plan.rev); // the revision `draft` was based on
  const [dirty, setDirty] = useState(false);
  const [mine, setMine] = useState<string | null>(null); // my text, after a clash with the partner's edit
  const [busy, setBusy] = useState<"save" | "tidy" | "agree" | null>(null);
  const [tidyBreak, setTidyBreak] = useState(false);
  const expect = useRef<{ rev: number; text: string } | null>(null); // my save in flight

  // A new revision arrived from the server.
  useEffect(() => {
    if (plan.rev === base) return;
    const own = expect.current?.rev === plan.rev;
    if (own) {
      setBase(plan.rev);
      setDirty((d) => d && draft !== expect.current?.text);
    } else if (dirty) {
      setMine(draft); // the partner changed it while I was typing
      setDraft(plan.text);
      setBase(plan.rev);
      setDirty(false);
    } else {
      setDraft(plan.text);
      setBase(plan.rev);
    }
    expect.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- react to new revisions only
  }, [plan.rev]);

  // Save shortly after typing stops.
  useEffect(() => {
    if (!dirty || busy) return;
    const t = setTimeout(async () => {
      setBusy("save");
      expect.current = { rev: base + 1, text: draft };
      if (!(await act({ type: "plan_edit", text: draft, rev: base }))) expect.current = null;
      setBusy(null);
    }, SAVE_AFTER_MS);
    return () => clearTimeout(t);
  }, [draft, dirty, base, busy, act]);

  function type(text: string) {
    setDraft(text);
    setDirty(true);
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
                setDirty(true);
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
        <PillButton variant="ai" icon="sparkle-24-ink" onClick={tidy} disabled={!settled || !plan.text.trim() || !!busy}>
          {busy === "tidy" ? "Tidying…" : "Tidy the wording"}
        </PillButton>
      </div>
      {tidyBreak && (
        <Note tone="Info" role="status">
          The assistant needs a short break. Your plan is saved; try tidying again in a minute.
        </Note>
      )}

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
