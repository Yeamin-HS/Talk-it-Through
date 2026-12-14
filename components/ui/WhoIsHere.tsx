import { Avatar } from "./Avatar";
import { Chip, type ChipTone } from "./Chip";

// Web right rail (DESIGN.md §3): "WHO'S HERE" card with both avatars + status chips.
type Person = { role: "A" | "B"; label: string; you?: boolean; chip: string; tone: ChipTone };

export function WhoIsHere({ people }: { people: Person[] }) {
  return (
    <section aria-label="Who's here" className="w-full rounded-2xl border border-border bg-surface p-4">
      <p className="text-overline text-ink-3">WHO&apos;S HERE</p>
      <ul className="mt-3 flex flex-col gap-3">
        {people.map((p) => (
          <li key={p.role} className="flex items-center gap-3">
            <Avatar who={p.role} label={p.label} />
            <span className="min-w-0 flex-1 truncate text-body font-medium text-ink">
              {p.label}
              {p.you && " (you)"}
            </span>
            <Chip tone={p.tone}>{p.chip}</Chip>
          </li>
        ))}
      </ul>
    </section>
  );
}
