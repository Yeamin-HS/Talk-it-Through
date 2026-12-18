// Icons exported from the Figma file (public/icons/<name>-<size>-<colour>.svg).
// Each file keeps its Figma size and colour, so pick the variant the design uses.
// The full Figma icon set at 24 px (Lucide glyphs, 2 px stroke, ink colour).
export type BaseIcon =
  | "alert" | "arrow" | "back" | "bookmark" | "calendar" | "chat" | "check" | "clock"
  | "edit" | "eye" | "eyeoff" | "globe" | "heart" | "help" | "leave" | "lock" | "mic"
  | "pause" | "phone" | "plus" | "send" | "shield" | "sliders" | "sparkle" | "trash"
  | "user" | "wind" | "x";

export type IconName =
  | `${BaseIcon}-24-ink`
  | "alert-18-ink2" | "arrow-18-ink3" | "back-18-ink2" | "bookmark-18-ink2"
  | "calendar-18-a-ink" | "chat-22-ai-ink" | "check-16-white" | "check-18-a-ink"
  | "eye-24-ink" | "eyeoff-18-a-ink" | "eyeoff-18-ink2" | "eyeoff-20-ink2" | "eyeoff-24-ink"
  | "heart-18-a-ink" | "heart-18-b-ink" | "heart-20-a-ink"
  | "shield-18-help-ink" | "shield-20-help-ink" | "sliders-18-ink2"
  | "sparkle-18-ai-ink" | "sparkle-20-ai-ink" | "trash-20-ink2"
  | "clock-16-ink3"
  | "dot-8-a" | "dot-8-b" | "dot-8-ai" | "dot-8-neutral" | "dot-8-ok" | "dot-8-help";

// The colour in each file name, as its token. Icons are drawn as masks in these token
// colours (not as <img>), so they follow the dark theme too; light mode looks the same.
const TONE: Record<string, string> = {
  ink: "text-ink", ink2: "text-ink-2", ink3: "text-ink-3", white: "text-white",
  "a-ink": "text-a-ink", "b-ink": "text-b-ink", "ai-ink": "text-ai-ink", "help-ink": "text-help-ink",
  a: "text-a", b: "text-b", ai: "text-ai", ok: "text-ok", help: "text-help-ink", neutral: "text-ink-3",
};

export function Icon({ name, className = "" }: { name: IconName; className?: string }) {
  const [, size, ...tone] = name.split("-");
  return <MaskIcon name={name} size={Number(size)} className={`${TONE[tone.join("-")] ?? "text-ink"} ${className}`} />;
}

/** Round icon well used in cards (e.g. 40px circle with a 20px icon). */
export function IconWell({
  name,
  size,
  bg,
}: {
  name: IconName;
  size: 36 | 40 | 44;
  bg: "bg-a-soft" | "bg-b-soft" | "bg-ai-soft" | "bg-help-soft" | "bg-surface-2" | "bg-surface";
}) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full ${bg}`}
      style={{ width: size, height: size }}
    >
      <Icon name={name} />
    </span>
  );
}

/** A Figma icon used as a mask so it can take any token colour (text-*),
 *  e.g. when the colour depends on state (selected / not selected). */
export function MaskIcon({ name, size, className = "" }: { name: IconName; size: number; className?: string }) {
  const url = `url(/icons/${name}.svg)`;
  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 bg-current ${className}`}
      style={{
        width: size,
        height: size,
        maskImage: url,
        WebkitMaskImage: url,
        maskSize: "contain",
        WebkitMaskSize: "contain",
        maskRepeat: "no-repeat",
        WebkitMaskRepeat: "no-repeat",
        maskPosition: "center",
        WebkitMaskPosition: "center",
      }}
    />
  );
}
