"use client";

import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Icon, MaskIcon } from "@/components/ui/Icon";
import { Note } from "@/components/ui/Note";
import { OptionCard } from "@/components/ui/OptionCard";
import { Sheet } from "@/components/ui/Sheet";
import type { SaveChoice } from "@/lib/session/machine";
import type { SessionView, WrapUpChoices } from "@/lib/session/views";
import { Caption, ChoiceNote, StatusCard, type Act } from "./CoreBits";

// Screen 16 "Wrap-up" (spec §7.3 wrap_up, §8.3, §8.4, T5, DR6, DR10). Nothing is kept
// unless both choose to keep it. Each partner is told the other's choices (G18).
// The session closes when both finish, both delete, or after 10 minutes.

const CHOICES: { value: SaveChoice; title: string; description: string; icon: "x-24-ink" | "bookmark-24-ink" | "clock-24-ink" }[] = [
  { value: "none", title: "Don't save", description: "Everything from this session is deleted. This is the default.", icon: "x-24-ink" },
  { value: "save", title: "Save what you worked out", description: "Your summaries, shared view, options and plan. Only if you both choose this.", icon: "bookmark-24-ink" },
  {
    value: "remember",
    title: "Remember for next time",
    description: "Both of you must turn this on. “Forget this” works any time.",
    icon: "clock-24-ink",
  },
];

const KEEP_TEXT: Record<Exclude<SaveChoice, "none">, string> = {
  save: "save what you worked out together",
  remember: "remember this for next time",
};

/** What the partner chose, as a notice (§8.4: told of any save, memory or delete change). */
export function partnerNotice(label: string, p: WrapUpChoices, me: WrapUpChoices): string | null {
  if (p.deletedForMe) return `${label} deleted their own words from this session, so it won't be saved.`;
  if (p.deleteBoth) return me.deleteBoth ? null : `${label} asked to delete this for both of you (1 of 2).`;
  if (p.saveChoice !== "none") {
    const both = me.saveChoice !== "none";
    return `${label} chose to ${KEEP_TEXT[p.saveChoice]}. ${both ? "You both chose to keep it." : "It's kept only if you choose it too."}`;
  }
  return null;
}

export function WrapUp({ view, act }: { view: SessionView; act: Act }) {
  const me = view.me;
  const p = view.partner;
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"me" | "both" | null>(null);
  const run = async (body: object) => {
    setBusy(true);
    await act(body);
    setBusy(false);
  };

  if (me.done) return <WrapUpDone view={view} />;

  const agreed = me.planAgreed && p.planAgreed && view.plan?.text;
  const notice = partnerNotice(p.label, p, me);
  const bothTaps = Number(me.deleteBoth) + Number(p.deleteBoth);

  return (
    <>
      <div className="flex flex-col gap-3">
        <h1 className="text-title text-ink">Before you go</h1>
        <p className="text-body text-ink-2">Nothing from this session is kept unless you both choose to keep it.</p>
      </div>

      {view.left && !view.left.byMe && (
        <Note tone="Info" role="status">
          {p.label} left the session. Choose below whether to keep the summaries, shared view, options and plan, then tap Finish.
        </Note>
      )}

      {agreed ? (
        <section className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4">
          <p className="text-overline text-ok">YOUR PLAN · YOU BOTH AGREED</p>
          <p className="whitespace-pre-line text-body text-ink">{view.plan!.text}</p>
        </section>
      ) : (
        <ChoiceNote view={view} />
      )}

      {me.deletedForMe ? (
        <Note tone="Private" role="status">
          You deleted your own words from this session. Nothing from it will be kept.
        </Note>
      ) : (
        <fieldset className="flex flex-col gap-3" disabled={busy}>
          <legend className="mb-3 text-label text-ink">What should we keep?</legend>
          {CHOICES.map((c) => (
            <OptionCard
              key={c.value}
              name="keep"
              value={c.value}
              checked={me.saveChoice === c.value}
              onChange={() => run({ type: "save_choice", choice: c.value })}
              title={c.title}
              description={
                c.value === "remember" && !view.canRemember
                  ? "Both of you need \u201cRemember past sessions\u201d on in Settings first."
                  : c.description
              }
              icon={c.icon}
              disabled={c.value === "remember" && !view.canRemember}
            />
          ))}
        </fieldset>
      )}

      <div aria-live="polite" className="flex flex-col gap-3">
        {notice && (
          <Note tone="Info" role="status">
            {notice}
          </Note>
        )}
        {!me.deletedForMe && (
          <Note tone="Info">
            If you choose to save, {p.label} will be told. You&apos;ll be told if {p.label} changes anything too.
          </Note>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <div className={`grid gap-3 ${view.left ? "grid-cols-1" : "grid-cols-2"}`}>
          <Button variant="secondary" onClick={() => setConfirm("me")} disabled={busy || me.deletedForMe}>
            {me.deletedForMe ? "Deleted for you" : "Delete for me"}
          </Button>
          {!view.left && (
            <Button variant="danger" onClick={() => setConfirm("both")} disabled={busy || me.deleteBoth}>
              {bothTaps ? `Delete for both (${bothTaps} of 2)` : "Delete for both"}
            </Button>
          )}
        </div>
        {!view.left && <p className="text-small text-ink-3">&ldquo;Delete for both&rdquo; needs both of you to tap it.</p>}
      </div>

      <section className="flex flex-col gap-2 rounded-2xl bg-b-soft p-4">
        <p className="flex items-center gap-2 text-label text-b-ink">
          <Icon name="heart-18-b-ink" />A gentle reminder
        </p>
        <p className="text-body text-ink">
          Talking with each other matters more than this app. Try to keep the conversation going in person, too.
        </p>
      </section>

      <Button onClick={() => run({ type: "finish" })} disabled={busy}>
        Finish
      </Button>

      <Sheet open={confirm === "me"} onClose={() => setConfirm(null)} label="Delete for me?">
        <div className="flex flex-col gap-4">
          <h2 className="text-title text-ink">Delete your words now?</h2>
          <p className="text-body text-ink-2">
            Your side, answers and summary are deleted now, and this session won&apos;t be saved. {p.label} will be told
            that you deleted your own words, but not what they were.
          </p>
          <Button variant="danger" onClick={() => { setConfirm(null); run({ type: "delete_me" }); }}>
            Delete for me
          </Button>
          <Button variant="ghost" onClick={() => setConfirm(null)}>Keep for now</Button>
        </div>
      </Sheet>
      <Sheet open={confirm === "both"} onClose={() => setConfirm(null)} label="Delete for both?">
        <div className="flex flex-col gap-4">
          <h2 className="text-title text-ink">Delete this for both of you?</h2>
          <p className="text-body text-ink-2">
            {p.deleteBoth
              ? `${p.label} already asked. When you tap it too, everything from this session is deleted for both of you now.`
              : `${p.label} will be asked too. Only when you both tap it is everything deleted for both of you.`}
          </p>
          <Button variant="danger" onClick={() => { setConfirm(null); run({ type: "delete_both" }); }}>
            Delete for both
          </Button>
          <Button variant="ghost" onClick={() => setConfirm(null)}>Keep for now</Button>
        </div>
      </Sheet>
    </>
  );
}

/** After Finish: says who we're waiting for, and what will happen (spec §10). */
function WrapUpDone({ view }: { view: SessionView }) {
  const me = view.me;
  const p = view.partner;
  const keep = me.saveChoice !== "none";
  const outcome = !keep
    ? "Nothing from this session will be kept."
    : p.saveChoice !== "none" && !p.deletedForMe && !p.deleteBoth
      ? "You both chose to keep it."
      : `It's kept only if ${p.label} chooses it too.`;
  return (
    <div className="flex flex-col items-center gap-5 text-center">
      <span className="mt-4 flex size-16 items-center justify-center rounded-full bg-ok-soft text-ok" aria-hidden>
        <MaskIcon name="check-24-ink" size={30} />
      </span>
      <div className="flex flex-col gap-2">
        <h1 className="text-title text-ink">You&apos;re done</h1>
        <p className="text-body text-ink-2" aria-live="polite">
          Waiting for {p.label} to finish. {outcome}
        </p>
      </div>
      <StatusCard view={view} mine={["Finished", "OK"]} theirs={p.done ? ["Finished", "OK"] : ["Choosing", "Neutral"]} />
      <Caption>The session closes by itself within 10 minutes of the wrap-up starting.</Caption>
      <ButtonLink href="/home" variant="secondary">
        Back to home
      </ButtonLink>
    </div>
  );
}
