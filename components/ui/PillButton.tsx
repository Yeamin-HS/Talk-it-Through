import { MaskIcon, type IconName } from "./Icon";
import { Elapsed } from "./Elapsed";
import { Spinner } from "./Spinner";

// Rounded pill actions seen in the screens: "Tap to speak" (secondary),
// "Help me put this into words" / "Tidy the wording" (AI), quick replies.
const VARIANTS = {
  secondary: "border border-border bg-surface text-ink",
  ai: "bg-ai-soft text-ai-ink",
  selected: "bg-action text-action-ink", // a chosen quick reply (screen 09)
} as const;

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof VARIANTS;
  icon?: IconName;
  /** The AI is working on this action: a turning ring replaces the icon, and the pill
   *  isn't dimmed (pair it with `disabled` and a label such as "Tidying…"). */
  loading?: boolean;
};

export function PillButton({ variant = "secondary", icon, loading = false, className = "", children, type = "button", ...rest }: Props) {
  return (
    <button
      type={type}
      aria-busy={loading || undefined}
      className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-label ${loading ? "" : "disabled:opacity-50"} ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {loading ? <Spinner size={18} /> : icon && <MaskIcon name={icon} size={18} />}
      {children}
      {loading && <Elapsed className="opacity-70" />}
    </button>
  );
}
