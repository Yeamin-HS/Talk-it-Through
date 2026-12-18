"use client";

import { useSyncExternalStore } from "react";
import { THEME_COLOR, THEME_KEY } from "@/lib/theme";

// Light / dark switch for the headers (web header, session header, mobile top bars).
// The state lives on <html class="theme-dark">, so every toggle on the page stays in
// step; the choice is saved on this device (lib/theme.ts). A 40px round button like
// the other header buttons; the sun turns into a moon.

function subscribe(onChange: () => void) {
  const mo = new MutationObserver(onChange);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => mo.disconnect();
}
const isDark = () => document.documentElement.classList.contains("theme-dark");

export function setTheme(dark: boolean) {
  const root = document.documentElement;
  // A short colour cross-fade, skipped with reduced motion (see .theme-anim in globals.css).
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    root.classList.add("theme-anim");
    setTimeout(() => root.classList.remove("theme-anim"), 400);
  }
  root.classList.toggle("theme-dark", dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? THEME_COLOR.dark : THEME_COLOR.light);
  try {
    localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
  } catch {
    // private mode: the choice lasts for this page only
  }
}

export function ThemeToggle({ className = "" }: { className?: string }) {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  const label = dark ? "Switch to light theme" : "Switch to dark theme";
  return (
    <button
      type="button"
      onClick={() => setTheme(!dark)}
      aria-label={label}
      title={label}
      className={`group flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-ink transition duration-200 hover:border-ink-3 hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-a focus-visible:ring-offset-2 focus-visible:ring-offset-bg focus-visible:outline-none active:scale-90 ${className}`}
    >
      <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="theme-toggle-glyph overflow-visible">
        {/* Sun rays: spin away in dark mode */}
        <g className={`transition duration-500 ease-out motion-reduce:transition-none ${dark ? "scale-50 rotate-90 opacity-0" : "group-hover:rotate-45"}`}>
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        </g>
        {/* Sun disc, or the moon in dark mode */}
        <circle cx={12} cy={12} r={4} className={`transition duration-500 ease-out motion-reduce:transition-none ${dark ? "scale-0 opacity-0" : ""}`} />
        <path
          d="M20.5 14.1A8.5 8.5 0 1 1 9.9 3.5a6.6 6.6 0 0 0 10.6 10.6Z"
          className={`transition duration-500 ease-out motion-reduce:transition-none ${dark ? "rotate-0 scale-100 opacity-100 group-hover:-rotate-12" : "-rotate-90 scale-50 opacity-0"}`}
        />
      </svg>
    </button>
  );
}
