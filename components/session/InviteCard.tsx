"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Note } from "@/components/ui/Note";
import type { SessionView } from "@/lib/session/views";
import { TimeAgo } from "./TimeAgo";
import { topicTitle } from "./topics";

const SOFT = { A: "bg-a-soft", B: "bg-b-soft" } as const;
const BAR = { A: "bg-a", B: "bg-b" } as const;
const INK = { A: "text-a-ink", B: "text-b-ink" } as const;

// Figma M06/W06 "Partner B — invite to join". Shown on Home and on the
// session page to the partner who hasn't joined yet (spec §7.1, DR7).
export function InviteCard({ view }: { view: SessionView }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"join" | "not_now" | null>(null);
  const [failed, setFailed] = useState(false);
  const starter = view.partner;

  async function act(kind: "join" | "not_now") {
    setBusy(kind);
    setFailed(false);
    try {
      const res =
        kind === "join"
          ? await fetch(`/api/session/${view.id}/join`, { method: "POST" })
          : await fetch(`/api/session/${view.id}/action`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ type: "not_now" }),
            });
      if (res.ok || res.status === 409) {
        if (kind === "join" && res.ok) router.push(`/session/${view.id}`);
        else router.refresh();
        return;
      }
    } catch {}
    setFailed(true);
    setBusy(null);
  }

  return (
    <div className="flex w-full flex-col gap-4">
      <div className={`flex flex-col gap-4 rounded-2xl p-[18px] ${SOFT[starter.role]}`}>
        <div className="flex items-center gap-3">
          <Avatar who={starter.role} label={starter.label} />
          <div className={`flex min-w-0 flex-1 flex-col ${INK[starter.role]}`}>
            <p className="text-heading">{starter.label} is waiting for you</p>
            <p className="text-small">
              <TimeAgo iso={view.createdAt} />
            </p>
          </div>
        </div>
        <div>
          <Chip tone="Private">{topicTitle(view.topicType)}</Chip>
        </div>
        {view.note && (
          <div className="flex gap-3 rounded-xl bg-surface p-4">
            <span className={`w-[3px] shrink-0 rounded-full ${BAR[starter.role]}`} />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="text-overline text-ink-3">A NOTE FROM {starter.label.toUpperCase()}</p>
              <p className="text-body text-ink">{view.note}</p>
            </div>
          </div>
        )}
      </div>

      <Note tone="Private">
        When you join, you&apos;ll each tell your side privately. {starter.label} won&apos;t see your
        words.
      </Note>

      {failed && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-3 text-small text-danger">
          Something went wrong. Please try again.
        </p>
      )}

      <Button onClick={() => act("join")} disabled={busy !== null}>
        {busy === "join" ? "Joining…" : "Join now"}
      </Button>
      <Button variant="secondary" onClick={() => act("not_now")} disabled={busy !== null}>
        Not now
      </Button>
      <p className="text-center text-small text-ink-3">
        &ldquo;Not now&rdquo; is okay. {starter.label} will only see that you can&apos;t join right now.
      </p>
    </div>
  );
}
