import { Icon, type IconName } from "./Icon";

// Figma "Note" (6:35). AI = G2 (how well the system can do); Private = T1/DR6;
// Help = DR5/T6; Info = neutral notices.
export type NoteTone = "AI" | "Private" | "Help" | "Info";

const TONES: Record<NoteTone, { box: string; text: string; icon: IconName }> = {
  AI: { box: "bg-ai-soft", text: "text-ai-ink", icon: "sparkle-18-ai-ink" },
  Private: { box: "bg-surface-2", text: "text-ink-2", icon: "eyeoff-18-ink2" },
  Help: { box: "bg-help-soft", text: "text-help-ink", icon: "shield-18-help-ink" },
  Info: { box: "bg-surface-2", text: "text-ink-2", icon: "alert-18-ink2" },
};

// Default wording from DESIGN.md §2.
const DEFAULT_TEXT: Partial<Record<NoteTone, string>> = {
  AI: "Summaries can be wrong. Please check yours.",
  Private: "Only you can see this. Your partner can't.",
};

export function Note({
  tone = "Info",
  role,
  children,
}: {
  tone?: NoteTone;
  role?: "status" | "alert";
  children?: React.ReactNode;
}) {
  const t = TONES[tone];
  children ??= DEFAULT_TEXT[tone];
  return (
    <div role={role} className={`flex w-full items-start gap-2.5 rounded-xl px-3.5 py-3 ${t.box}`}>
      <Icon name={t.icon} className="mt-px" />
      <div className={`min-w-0 flex-1 text-small ${t.text}`}>{children}</div>
    </div>
  );
}
