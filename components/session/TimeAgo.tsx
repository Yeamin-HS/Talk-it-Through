"use client";

import { useEffect, useState } from "react";

function ago(iso: string): string {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return "Started just now";
  return `Started ${mins} minute${mins === 1 ? "" : "s"} ago`;
}

/** "Started 2 minutes ago", kept fresh every 30 s. */
export function TimeAgo({ iso }: { iso: string }) {
  const [text, setText] = useState(() => ago(iso));
  useEffect(() => {
    const t = setInterval(() => setText(ago(iso)), 30_000);
    return () => clearInterval(t);
  }, [iso]);
  return <span suppressHydrationWarning>{text}</span>;
}
