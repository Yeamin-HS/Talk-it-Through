import { Icon, type IconName } from "./Icon";

// Figma "Chip" (5:141). Teal = Partner A, peach = Partner B, lilac = AI.
export type ChipTone = "A" | "B" | "AI" | "Neutral" | "Private" | "OK" | "Help";

const TONES: Record<ChipTone, { box: string; text: string; dot: IconName }> = {
  A: { box: "bg-a-soft", text: "text-a-ink", dot: "dot-8-a" },
  B: { box: "bg-b-soft", text: "text-b-ink", dot: "dot-8-b" },
  AI: { box: "bg-ai-soft", text: "text-ai-ink", dot: "dot-8-ai" },
  Neutral: { box: "bg-surface-2", text: "text-ink-2", dot: "dot-8-neutral" },
  Private: { box: "border border-border bg-surface", text: "text-ink-2", dot: "dot-8-neutral" },
  OK: { box: "bg-ok-soft", text: "text-ok", dot: "dot-8-ok" },
  Help: { box: "bg-help-soft", text: "text-help-ink", dot: "dot-8-help" },
};

export function Chip({
  tone = "Neutral",
  dot = true,
  children,
}: {
  tone?: ChipTone;
  dot?: boolean;
  children: React.ReactNode;
}) {
  const t = TONES[tone];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full py-[5px] pr-3 pl-2.5 ${t.box}`}>
      {dot && <Icon name={t.dot} />}
      <span className={`whitespace-nowrap text-caption ${t.text}`}>{children}</span>
    </span>
  );
}
