"use client";

import { useEffect, useState } from "react";

/** Whole seconds since the component mounted, updated every second. */
export function useElapsed(): number {
  const [start] = useState(() => Date.now());
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSecs(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(t);
  }, [start]);
  return secs;
}

export const formatElapsed = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

/** "0:07": how long the AI has been working, shown next to the Spinner so couples and the
 *  team can see how long a response takes. Hidden from screen readers: inside a live
 *  status region it would otherwise be read out every second. */
export function Elapsed({ secs, className = "" }: { secs?: number; className?: string }) {
  const own = useElapsed();
  return (
    <span aria-hidden className={`shrink-0 tabular-nums ${className}`}>
      {formatElapsed(secs ?? own)}
    </span>
  );
}
