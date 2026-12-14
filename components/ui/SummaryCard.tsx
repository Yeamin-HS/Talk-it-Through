import { Chip } from "./Chip";

// DESIGN.md §2 "Summary card": white card, 5px left bar in the owner's colour,
// overline in the owner's ink ("RAFI · CONFIRMED"), body 16. Optional
// "Edited by Rafi" marker (content-free, T1). The own-summary variant adds
// FEELINGS / NEEDS chip rows.
const BAR = { A: "bg-a", B: "bg-b" } as const;
const INK = { A: "text-a-ink", B: "text-b-ink" } as const;

type Props = {
  owner: "A" | "B";
  overline: string;
  editedBy?: string;
  feelings?: string[];
  needs?: string[];
  children: React.ReactNode;
};

function ChipRow({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-overline text-ink-3">{title}</p>
      <div className="flex flex-wrap gap-2">
        {items.map((i) => (
          <Chip key={i} tone="Neutral" dot={false}>
            {i}
          </Chip>
        ))}
      </div>
    </div>
  );
}

export function SummaryCard({ owner, overline, editedBy, feelings, needs, children }: Props) {
  return (
    <div className="flex w-full overflow-hidden rounded-2xl border border-border bg-surface">
      <span className={`w-[5px] shrink-0 ${BAR[owner]}`} />
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
        <div className="flex items-center gap-2">
          <p className={`min-w-0 flex-1 text-overline ${INK[owner]}`}>{overline}</p>
          {editedBy && (
            <Chip tone="Private" dot={false}>
              Edited by {editedBy}
            </Chip>
          )}
        </div>
        <div className="text-body text-ink">{children}</div>
        {feelings && feelings.length > 0 && <ChipRow title="FEELINGS" items={feelings} />}
        {needs && needs.length > 0 && <ChipRow title="NEEDS" items={needs} />}
      </div>
    </div>
  );
}
