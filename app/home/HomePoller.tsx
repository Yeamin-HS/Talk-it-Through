"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { usePoll } from "@/components/session/usePoll";
import { homeKey } from "@/components/session/homeKey";

// App-wide heartbeat while Home is open (every 5 s). When the partner's
// presence or the couple's open session changes, re-render Home on the server.
export default function HomePoller({ stateKey }: { stateKey: string }) {
  const router = useRouter();
  const current = useRef(stateKey);
  useEffect(() => {
    current.current = stateKey;
  }, [stateKey]);

  usePoll(async () => {
    const res = await fetch("/api/presence", { method: "POST" }).catch(() => null);
    if (!res) return;
    if (res.status === 401) return router.replace("/login");
    if (!res.ok) return;
    const data = await res.json();
    if (homeKey(data.session, data.partnerOnline) !== current.current) router.refresh();
  }, 5_000);

  return null;
}

