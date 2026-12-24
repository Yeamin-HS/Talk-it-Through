"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Note } from "@/components/ui/Note";
import { Sheet } from "@/components/ui/Sheet";
import { Toggle } from "@/components/ui/Toggle";
import { HelpDirectory } from "./HelpDirectory";

export function HelpSheet({ open, onClose, onPause }: { open: boolean; onClose: () => void; onPause?: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} label="Help">
      <div className="flex flex-col gap-4">
        <h2 className="text-title text-ink">Help is here</h2>
        <p lang="bn" className="text-bangla-lg text-ink-2">আপনি একা নন। সাহায্য পাওয়া যায়।</p>
        <Note tone="Help">If you or someone else is in danger right now, call 999.</Note>
        <HelpDirectory />
        {onPause && (
          <Button variant="quiet" onClick={onPause}>
            Pause the session
          </Button>
        )}
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
      </div>
    </Sheet>
  );
}

/** Leave (T3) ends the session for both. Keeping what they worked out together is optional, off by
 *  default, offered only once something shared exists, and kept only if the partner
 *  chooses it too (§8.3). */
export function LeaveSheet({
  open,
  onClose,
  onLeave,
  partnerLabel,
  canKeep,
}: {
  open: boolean;
  onClose: () => void;
  onLeave: (keep: boolean) => void;
  partnerLabel: string;
  canKeep: boolean;
}) {
  const [keep, setKeep] = useState(false);
  return (
    <Sheet open={open} onClose={onClose} label="Leave this session?">
      <div className="flex flex-col gap-4">
        <h2 className="text-title text-ink">Leave this session?</h2>
        <p className="text-body text-ink-2">
          This ends the session for both of you. {partnerLabel} will see that you left.
          {canKeep && keep
            ? ` ${partnerLabel} can choose to keep it too; if not, everything is deleted.`
            : " Everything from it is deleted."}
        </p>
        {canKeep && (
          <div className="flex items-start gap-3 rounded-2xl border border-border bg-surface p-4">
            <div className="min-w-0 flex-1">
              <p className="text-label text-ink">Keep what you worked out</p>
              <p className="text-small text-ink-3">Your summaries, shared view, options and plan. Kept only if {partnerLabel} chooses it too. Your private writing is always deleted.</p>
            </div>
            <Toggle checked={keep} onChange={setKeep} label="Keep what you worked out" />
          </div>
        )}
        <Button onClick={() => onLeave(canKeep && keep)}>Leave session</Button>
        <Button variant="ghost" onClick={onClose}>
          Stay
        </Button>
      </div>
    </Sheet>
  );
}
