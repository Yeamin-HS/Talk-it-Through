"use client";

import { useEffect, useRef } from "react";

/** Calls fn now and then every `ms` while `active`. Skips a tick if the
 *  previous call is still running (slow mobile networks). */
export function usePoll(fn: () => Promise<void> | void, ms: number, active = true) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return;
    let busy = false;
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        await ref.current();
      } finally {
        busy = false;
      }
    };
    tick();
    const t = setInterval(tick, ms);
    return () => clearInterval(t);
  }, [ms, active]);
}
