import { MaskIcon, type IconName } from "./Icon";

// DESIGN.md §2 "Insight block": Agree (ok), Differ (neutral), Misunderstanding (AI).
export type InsightTone = "agree" | "differ" | "misunderstanding";

const TONES: Record<InsightTone, { box: string; ink: string; dot: string; icon: IconName }> = {
  agree: { box: "bg-ok-soft", ink: "text-ok", dot: "bg-ok", icon: "check-24-ink" },
  differ: { box: "bg-surface-2", ink: "text-ink-2", dot: "bg-ink-2", icon: "alert-24-ink" },
  misunderstanding: { box: "bg-ai-soft", ink: "text-ai-ink", dot: "bg-ai-ink", icon: "sparkle-24-ink" },
};

export function InsightBlock({ tone, title, items }: { tone: InsightTone; title: string; items: string[] }) {
  const t = TONES[tone];
  return (
    <div className={`flex w-full flex-col gap-2.5 rounded-2xl p-4 ${t.box}`}>
      <p className={`flex items-center gap-2 text-label ${t.ink}`}>
        <MaskIcon name={t.icon} size={18} />
        {title}
      </p>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item} className="flex items-start gap-2.5 text-body text-ink">
            <span className={`mt-[9px] size-1.5 shrink-0 rounded-full ${t.dot}`} />
            <span className="min-w-0 flex-1">{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
