import Link from "next/link";
import { Icon, type IconName } from "./Icon";

// 40px round surface button (settings, back). Label is for screen readers.
const CLASS =
  "flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface transition duration-200 hover:border-ink-3 hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-a focus-visible:ring-offset-2 focus-visible:ring-offset-bg focus-visible:outline-none active:scale-90";

export function IconLink({
  href,
  icon,
  label,
  children,
}: {
  href: string;
  icon?: IconName;
  label: string;
  children?: React.ReactNode; // custom glyph instead of `icon`
}) {
  return (
    <Link href={href} aria-label={label} className={CLASS}>
      {icon ? <Icon name={icon} /> : children}
    </Link>
  );
}
