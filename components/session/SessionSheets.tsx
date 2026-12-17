"use client";

import { Button } from "@/components/ui/Button";
import { Note } from "@/components/ui/Note";
import { Sheet } from "@/components/ui/Sheet";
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

export function LeaveSheet({
  open,
  onClose,
  onLeave,
  partnerLabel,
}: {
  open: boolean;
  onClose: () => void;
  onLeave: () => void;
  partnerLabel: string;
}) {
  return (
    <Sheet open={open} onClose={onClose} label="Leave for now?">
      <div className="flex flex-col gap-4">
        <h2 className="text-title text-ink">Leave for now?</h2>
        <p className="text-body text-ink-2">
          The session pauses for both of you. Nothing is lost, and you can come back from Home.
          {` ${partnerLabel}`} will see that you left for now.
        </p>
        <Button onClick={onLeave}>Leave for now</Button>
        <Button variant="ghost" onClick={onClose}>
          Stay
        </Button>
      </div>
    </Sheet>
  );
}
