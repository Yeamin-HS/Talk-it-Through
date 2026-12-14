import Link from "next/link";

// Figma "Button" (5:119). Primary is neutral slate so neither partner's colour
// dominates (G6). Height 52 (tap target ≥ 44).
export type ButtonVariant = "primary" | "secondary" | "quiet" | "ghost" | "danger";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-action text-action-ink",
  secondary: "border border-border bg-surface text-ink",
  quiet: "bg-surface-2 text-ink",
  ghost: "text-ink-2",
  danger: "bg-danger-soft text-danger",
};

export function buttonClass(variant: ButtonVariant = "primary", extra = "") {
  return `flex h-[52px] w-full items-center justify-center rounded-[14px] px-5 text-body leading-5 font-semibold transition-opacity disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${extra}`;
}

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant };

export function Button({ variant = "primary", className = "", type = "button", ...rest }: Props) {
  return <button type={type} className={buttonClass(variant, className)} {...rest} />;
}

export function ButtonLink({
  variant = "primary",
  className = "",
  ...rest
}: React.ComponentProps<typeof Link> & { variant?: ButtonVariant }) {
  return <Link className={buttonClass(variant, className)} {...rest} />;
}
