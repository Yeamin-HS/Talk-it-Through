"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Note } from "@/components/ui/Note";
import { InviteCard } from "@/components/session/InviteCard";
import { PresencePair } from "@/components/session/PresencePair";
import { usePoll } from "@/components/session/usePoll";
import type { SessionView } from "@/lib/session/views";
import WaitingRoom from "./WaitingRoom";

const POLL_MS = 2_000; // §5.2
const HEARTBEAT_MS = 10_000; // §7.2

export default function SessionRoom({ initial }: { initial: SessionView }) {
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [misses, setMisses] = useState(0);
  const live = view.state !== "cancelled" && view.state !== "closed";

  usePoll(async () => {
    try {
      const res = await fetch(`/api/session/${view.id}/state`, { cache: "no-store" });
      if (res.status === 401) return router.replace("/login");
      if (res.status === 404) return router.replace("/home");
      if (res.ok) {
        setView(await res.json());
        setMisses(0);
        return;
      }
    } catch {}
    setMisses((m) => m + 1);
  }, POLL_MS, live);

  usePoll(async () => {
    await fetch(`/api/session/${view.id}/heartbeat`, { method: "POST" }).catch(() => {});
  }, HEARTBEAT_MS, live);

  return (
    <main className="mx-auto flex w-full max-w-[480px] flex-1 flex-col lg:max-w-[520px] lg:py-10">
      {misses >= 3 && (
        <div className="px-4 pt-3 lg:px-0">
          <Note tone="Info" role="status">The connection is slow. Trying again…</Note>
        </div>
      )}
      <Body view={view} onChange={setView} />
    </main>
  );
}

function Body({ view, onChange }: { view: SessionView; onChange: (v: SessionView) => void }) {
  if (view.state === "waiting") {
    if (!view.me.joined) {
      return (
        <div className="px-4 py-6 lg:p-0">
          <InviteCard view={view} />
        </div>
      );
    }
    return <WaitingRoom view={view} onChange={onChange} />;
  }
  if (view.state === "cancelled") return <Cancelled view={view} />;
  return <Started view={view} />;
}

function Ended({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-10 text-center lg:px-0">
      <h1 className="text-title text-ink">{title}</h1>
      <p className="text-body text-ink-2">{body}</p>
      <ButtonLink href="/home" className="mt-4">
        Back to home
      </ButtonLink>
    </div>
  );
}

// §7.1: gentle notes; no reasons beyond what the partner chose to share.
function Cancelled({ view }: { view: SessionView }) {
  const p = view.partner.label;
  if (view.cancelReason === "not_now" && view.startedByMe)
    return <Ended title={`${p} can't join right now`} body="Try again later 🙂" />;
  if (view.cancelReason === "timeout")
    return (
      <Ended
        title="The invite has closed"
        body="It stayed open for 30 minutes. You can start a new one any time."
      />
    );
  if (view.cancelReason === "cancel" && !view.startedByMe)
    return <Ended title={`${p} cancelled the invite`} body="That's okay. Either of you can start a new one any time." />;
  return <Ended title="This invite has ended" body="You can start a new session from home any time." />;
}

// check_in and later states are built in M4 onwards.
function Started({ view }: { view: SessionView }) {
  return (
    <div className="flex flex-col items-center gap-5 px-4 py-10 text-center lg:px-0">
      <PresencePair me={view.me} partner={view.partner} partnerJoined />
      <h1 className="text-title text-ink">You&apos;re both here</h1>
      <Card className="p-4 text-left">
        <Note tone="AI">The session has started. The calm-first check-in comes next.</Note>
      </Card>
    </div>
  );
}
