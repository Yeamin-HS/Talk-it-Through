"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip, type ChipTone } from "@/components/ui/Chip";
import { Icon } from "@/components/ui/Icon";
import { PresencePair } from "@/components/session/PresencePair";
import type { SessionView } from "@/lib/session/views";

const NOTE_BOX = { A: "bg-a-soft text-a-ink", B: "bg-b-soft text-b-ink" } as const;

// What the waiting partner sees of the other: presence only (§7.1).
function partnerChip(v: SessionView): [ChipTone, string] {
  const { joined, presence } = v.partner;
  if (joined) return presence === "here" ? ["OK", "Joined"] : ["Neutral", "Joined · seems offline"];
  return presence === "offline" ? ["Neutral", "Not online yet"] : ["Neutral", "Online · not joined yet"];
}

// Figma M05 / W05 "Waiting room — partner not joined". Also shown to the
// partner who joined while the starter is away.
export default function WaitingRoom({
  view,
  onChange,
}: {
  view: SessionView;
  onChange: (v: SessionView) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const p = view.partner;
  const [tone, label] = partnerChip(view);
  const noteAuthor = view.startedByMe ? view.me : view.partner;

  async function leave() {
    setBusy(true);
    const res = await fetch(`/api/session/${view.id}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: view.startedByMe ? "cancel" : "not_now" }),
    }).catch(() => null);
    if (res?.ok) {
      if (view.startedByMe) return router.replace("/home");
      return onChange(await res.json());
    }
    setBusy(false);
  }

  return (
    <>
      <div className="flex items-center px-4 py-2 lg:hidden">
        <h1 className="min-w-0 flex-1 text-heading text-ink">Waiting room</h1>
      </div>
      <div className="flex flex-col gap-5 px-4 py-6 lg:p-0">
        <div className="flex flex-col items-center gap-3 text-center" aria-live="polite">
          <PresencePair me={view.me} partner={p} partnerJoined={p.joined} />
          <h2 className="text-title text-ink">
            {p.joined ? `${p.label} seems to be offline` : `${p.label} hasn't joined yet`}
          </h2>
          <p className="text-body text-ink-2">
            We&apos;ll start when you&apos;re both here, each on your own phone. Nothing starts without
            both of you.
          </p>
        </div>

        <Card className="flex flex-col gap-3 p-4">
          <div className="flex items-center gap-2.5">
            <Avatar who={view.me.role} label={view.me.label} />
            <p className="min-w-0 flex-1 truncate text-body font-medium text-ink">{view.me.label} (you)</p>
            <Chip tone="OK">Joined</Chip>
          </div>
          <div className="flex items-center gap-2.5">
            <Avatar who={p.role} label={p.label} />
            <p className="min-w-0 flex-1 truncate text-body font-medium text-ink">{p.label}</p>
            <Chip tone={tone}>{label}</Chip>
          </div>
        </Card>

        {view.note && (
          <div className={`flex flex-col gap-1.5 rounded-[14px] p-4 ${NOTE_BOX[noteAuthor.role]}`}>
            <p className="text-overline">
              {view.startedByMe ? `YOUR NOTE TO ${p.label.toUpperCase()}` : `A NOTE FROM ${p.label.toUpperCase()}`}
            </p>
            <p className="text-body">&ldquo;{view.note}&rdquo;</p>
          </div>
        )}

        <p className="flex items-center justify-center gap-2 text-small text-ink-3">
          <Icon name="clock-16-ink3" />
          The invite stays open for 30 minutes.
        </p>

        <Button variant="secondary" onClick={leave} disabled={busy}>
          {view.startedByMe ? "Cancel invite" : "Not now"}
        </Button>
      </div>
    </>
  );
}
