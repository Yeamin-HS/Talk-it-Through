"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";

// Web (≥ lg) top bar from the 1280 frames: logo left, account controls right, then the
// theme toggle. Sticky and slightly see-through; a soft shadow appears once the page
// scrolls. The logo's circles lean together on hover. With `nav`, Home and Settings
// links sit after the logo, the current page underlined.
const NAV = [
  { href: "/home", label: "Home" },
  { href: "/settings", label: "Settings" },
] as const;

/** True once the page has scrolled a little (for the header's shadow). */
export function useScrolled(px = 4) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > px);
    on();
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, [px]);
  return scrolled;
}

/** Shared look of the sticky web headers (this one and the session header). */
export function headerClass(scrolled: boolean) {
  return `sticky top-0 z-30 hidden w-full items-center gap-3 border-b bg-surface/85 px-10 py-4 backdrop-blur-md transition-[box-shadow,border-color] duration-300 lg:flex ${
    scrolled ? "border-border shadow-[0_6px_24px_-12px_rgb(0_0_0/0.25)]" : "border-border/70"
  }`;
}

export function WebHeader({ nav = false, children }: { nav?: boolean; children?: React.ReactNode }) {
  const pathname = usePathname();
  const scrolled = useScrolled();
  return (
    <header className={headerClass(scrolled)}>
      <Link href="/" aria-label="Home" className="group rounded-full transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-a focus-visible:ring-offset-4 focus-visible:ring-offset-surface focus-visible:outline-none">
        <Logo size={26} />
      </Link>
      {nav && (
        <nav aria-label="Main" className="ml-6 flex items-center gap-1">
          {NAV.map(({ href, label }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`relative rounded-full px-3.5 py-2 text-label transition-colors duration-200 after:absolute after:inset-x-3.5 after:bottom-1 after:h-0.5 after:origin-left after:rounded-full after:bg-a after:transition-transform after:duration-300 focus-visible:ring-2 focus-visible:ring-a focus-visible:outline-none ${
                  active ? "text-ink after:scale-x-100" : "text-ink-2 after:scale-x-0 hover:bg-surface-2 hover:text-ink hover:after:scale-x-50"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>
      )}
      <span className="flex-1" />
      {children}
      {children && <span aria-hidden className="mx-1 h-6 w-px bg-border" />}
      <ThemeToggle />
    </header>
  );
}
