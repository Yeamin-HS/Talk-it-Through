import { Avatar } from "./Avatar";
import { Chip, type ChipTone } from "./Chip";

// DESIGN.md §2 "Partner status row". Status only, never content (spec §8).
export function PartnerStatusRow({
  partner,
  text,
  chip,
  chipTone = "Neutral",
}: {
  partner: { role: "A" | "B"; label: string };
  text: string;
  chip: string;
  chipTone?: ChipTone;
}) {
  return (
    <div className="flex w-full items-center gap-3" aria-live="polite">
      <Avatar who={partner.role} label={partner.label} />
      <p className="min-w-0 flex-1 text-small text-ink-2">{text}</p>
      <Chip tone={chipTone}>{chip}</Chip>
    </div>
  );
}
