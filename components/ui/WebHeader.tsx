import Link from "next/link";
import { Logo } from "./Logo";

// Web (≥ lg) top bar from the 1280 frames: logo left, account controls right.
export function WebHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="hidden w-full items-center gap-3 border-b border-border bg-surface px-10 py-4 lg:flex">
      <Link href="/" aria-label="Home">
        <Logo size={26} />
      </Link>
      <span className="flex-1" />
      {children}
    </header>
  );
}
