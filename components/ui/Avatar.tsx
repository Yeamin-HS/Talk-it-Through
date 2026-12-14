import { Icon } from "./Icon";

// Figma "Avatar" (6:10). Partner A = teal, B = peach, AI = lilac sparkle.
// Shows the nickname's initial only (never real names, spec §2).
export function Avatar({ who, label = "" }: { who: "A" | "B" | "AI"; label?: string }) {
  if (who === "AI") {
    return (
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[18px] bg-ai-soft">
        <Icon name="sparkle-18-ai-ink" />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={`flex size-9 shrink-0 items-center justify-center rounded-[18px] text-label text-action-ink ${
        who === "A" ? "bg-a" : "bg-b"
      }`}
    >
      {label.charAt(0).toUpperCase()}
    </span>
  );
}
