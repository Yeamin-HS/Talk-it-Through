import { MaskIcon, type IconName } from "./Icon";

// Rounded pill actions seen in the screens: "Hold to speak" (secondary),
// "Help me put this into words" / "Tidy the wording" (AI), quick replies.
const VARIANTS = {
  secondary: "border border-border bg-surface text-ink",
  ai: "bg-ai-soft text-ai-ink",
  selected: "bg-action text-action-ink", // a chosen quick reply (screen 09)
} as const;

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof VARIANTS;
  icon?: IconName;
};

export function PillButton({ variant = "secondary", icon, className = "", children, type = "button", ...rest }: Props) {
  return (
    <button
      type={type}
      className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-label disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {icon && <MaskIcon name={icon} size={18} />}
      {children}
    </button>
  );
}
