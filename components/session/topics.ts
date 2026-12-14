import type { IconName } from "@/components/ui/Icon";
import type { TopicType } from "@/lib/session/machine";

// Topic options from Figma M04/W04.
// `glyph` is the Figma export closest to 20 px (used as a mask, coloured by state).
export const TOPIC_OPTIONS: { type: TopicType; title: string; description?: string; glyph: IconName }[] = [
  { type: "disagreement", title: "Something we disagree on", description: "Each of you tells your side privately", glyph: "chat-22-ai-ink" },
  { type: "decision", title: "A decision to make together", glyph: "check-18-a-ink" },
  { type: "plan", title: "Plan something together", glyph: "calendar-18-a-ink" },
  { type: "checkin", title: "Just check in", glyph: "heart-20-a-ink" },
];

export function topicTitle(t: TopicType): string {
  return TOPIC_OPTIONS.find((o) => o.type === t)?.title ?? "";
}
