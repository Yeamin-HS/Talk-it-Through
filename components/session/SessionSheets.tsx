"use client";

import { Button } from "@/components/ui/Button";
import { Note } from "@/components/ui/Note";
import { Sheet } from "@/components/ui/Sheet";

// D5 (spec §13): verify every number with the team before the study (spec §8.8).
// M8 turns this into the full help directory (screen 19).
const CONTACTS = [
  { name: "National emergency", detail: "Police, fire, ambulance", tel: "999" },
  { name: "Women and children violence helpline", detail: "Free, 24 hours", tel: "109" },
  { name: "Kaan Pete Roi", detail: "Emotional support, someone to listen", tel: null },
  { name: "Someone you trust", detail: "A counsellor, friend or family member", tel: null },
];

export function HelpSheet({ open, onClose, onPause }: { open: boolean; onClose: () => void; onPause?: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} label="Help">
      <div className="flex flex-col gap-4">
        <h2 className="text-title text-ink">Help is here</h2>
        <p lang="bn" className="text-bangla-lg text-ink-2">আপনি একা নন। সাহায্য পাওয়া যায়।</p>
        <Note tone="Help">If you or someone else is in danger right now, call 999.</Note>
        <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-surface">
          {CONTACTS.map((c) => (
            <li key={c.name} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-body font-medium text-ink">{c.name}</p>
                <p className="text-small text-ink-2">{c.detail}</p>
              </div>
              {c.tel && (
                <a href={`tel:${c.tel}`} className="inline-flex h-10 items-center rounded-full bg-action px-4 text-body font-semibold text-action-ink">
                  {c.tel}
                </a>
              )}
            </li>
          ))}
        </ul>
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
