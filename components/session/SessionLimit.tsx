"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";

// The couple has used all its sessions (spec §7.1). The words are the team's.
export function LimitSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} label="Session limit reached">
      <div className="flex flex-col gap-4">
        <h2 className="text-title text-ink">Your total session limit is over</h2>
        <p className="text-body text-ink-2">If you want to increase the limit, talk with the research team.</p>
        <Button onClick={onClose}>Close</Button>
      </div>
    </Sheet>
  );
}

/** Home's start buttons once the limit is reached: they open the pop-up instead. */
export function LimitTrigger({ className, children }: { className: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" className={className} onClick={() => setOpen(true)}>
        {children}
      </button>
      <LimitSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}
