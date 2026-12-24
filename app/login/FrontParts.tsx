"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { IconWell, MaskIcon, type IconName } from "@/components/ui/Icon";
import { Logo } from "@/components/ui/Logo";
import { Sheet } from "@/components/ui/Sheet";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { headerClass, useScrolled } from "@/components/ui/WebHeader";
import { HelpDirectory } from "@/components/session/HelpDirectory";
import { LANG_COOKIE, type Lang, type LoginCopy } from "./copy";

// The front page's interactive parts (/login): header with the EN / বাংলা switch,
// the Privacy and Help sheets, the banner, the "How a session works" steps and the
// illustration row. Every colour comes from the tokens (so light and dark both work),
// except the banner, which is a dark picture in both themes.

const focusRing = "focus-visible:ring-2 focus-visible:ring-a focus-visible:outline-none";

/** EN / বাংলা: a cookie the server reads, then a refresh re-renders the page in that language. */
export function LangSwitch({ lang, label }: { lang: Lang; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  function pick(next: Lang) {
    if (next === lang || pending) return;
    document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    start(() => router.refresh());
  }
  const options: [Lang, string][] = [
    ["en", "EN"],
    ["bn", "বাংলা"],
  ];
  return (
    <div role="radiogroup" aria-label={label} aria-busy={pending || undefined} className="flex h-11 shrink-0 items-center gap-0.5 rounded-full border border-border bg-surface-2 p-0.5">
      {options.map(([value, text]) => {
        const on = value === lang;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={on}
            lang={value}
            onClick={() => pick(value)}
            className={`h-10 min-w-11 rounded-full px-3 text-label transition-colors duration-200 ${focusRing} ${
              on ? "bg-surface text-ink shadow-[0_1px_3px_rgb(0_0_0/0.12)]" : "text-ink-2 hover:text-ink"
            }`}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}

const PRIVACY_ICONS: [IconName, "bg-a-soft" | "bg-surface-2" | "bg-ai-soft" | "bg-help-soft"][] = [
  ["heart-20-a-ink", "bg-a-soft"],
  ["eyeoff-20-ink2", "bg-surface-2"],
  ["trash-20-ink2", "bg-surface-2"],
  ["sparkle-20-ai-ink", "bg-ai-soft"],
  ["shield-20-help-ink", "bg-help-soft"],
];

/** "Privacy" or "Help": a text button that opens its sheet (in a portal, so the sticky
 *  header's backdrop blur can't trap the fixed sheet). */
export function InfoLink({ kind, t, lang, className = "" }: { kind: "privacy" | "help"; t: LoginCopy; lang: Lang; className?: string }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const title = kind === "privacy" ? t.privacy.title : t.help.title;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className={className}>
        {kind === "privacy" ? t.nav.privacy : t.nav.help}
      </button>
      {open &&
        createPortal(
          <Sheet open onClose={close} label={title}>
            <div lang={lang} className="flex flex-col gap-5">
              <h2 className="text-title text-ink">{title}</h2>
              {kind === "privacy" ? (
                <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
                  {t.privacy.items.map((p, i) => (
                    <li key={p.title} className="flex items-start gap-3.5 px-4 py-3.5">
                      <IconWell name={PRIVACY_ICONS[i][0]} size={40} bg={PRIVACY_ICONS[i][1]} />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <p className="text-body font-medium text-ink">{p.title}</p>
                        <p className="text-small text-ink-2">{p.body}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <>
                  <p className="text-body text-ink-2">{t.help.body}</p>
                  <HelpDirectory />
                </>
              )}
              <Button variant="secondary" onClick={close}>
                {t.close}
              </Button>
            </div>
          </Sheet>,
          document.body,
        )}
    </>
  );
}

const navLink = `rounded-full px-3.5 py-2 text-label text-ink-2 transition-colors duration-200 hover:bg-surface-2 hover:text-ink ${focusRing}`;

/** Web: sticky bar (logo + tagline, How it works / Privacy / Help, chip, language, theme).
 *  Mobile: a plain top bar with the logo, language and theme; Privacy and Help are in the footer. */
export function FrontHeader({ t, lang }: { t: LoginCopy; lang: Lang }) {
  const scrolled = useScrolled();
  return (
    <>
      <header className={headerClass(scrolled)}>
        <div className="mx-auto flex w-full max-w-[1132px] items-center gap-3">
          <Logo size={26} tagline={t.tagline} />
          <nav aria-label={t.nav.main} className="ml-8 flex items-center gap-1">
            <a href="#how" className={navLink}>
              {t.nav.how}
            </a>
            <InfoLink kind="privacy" t={t} lang={lang} className={navLink} />
            <InfoLink kind="help" t={t} lang={lang} className={navLink} />
          </nav>
          <span className="flex-1" />
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-a-soft px-3 text-caption text-a-ink">
            <MaskIcon name="lock-24-ink" size={14} />
            {t.privateStudy}
          </span>
          <LangSwitch lang={lang} label={t.language} />
          <ThemeToggle className="size-11!" />
        </div>
      </header>
      <header className="flex items-center gap-2 px-4 pt-4 pb-2 lg:hidden">
        <span className="min-w-0 flex-1">
          <Logo size={26} tagline={t.tagline} />
        </span>
        <LangSwitch lang={lang} label={t.language} />
        <ThemeToggle className="size-11!" />
      </header>
    </>
  );
}

/** The banner at the top of the intro card: the team's picture (public/brand/hero.jpg).
 *  The card has the picture's shape, so it fills the card with nothing cut off (only the
 *  last few rows, where a stray mark shows).
 *  Until it loads, or if it's missing, a dark-green card with the same words shows instead. */
export function HeroBanner({ t, src = "/brand/hero.jpg" }: { t: LoginCopy; src?: string }) {
  const img = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<"loading" | "ok" | "failed">("loading");
  // The picture may finish (or fail) before React hydrates, when onLoad/onError never fire.
  useEffect(() => {
    const el = img.current;
    if (el?.complete) setState(el.naturalWidth > 0 ? "ok" : "failed");
  }, []);
  return (
    <div className="relative aspect-[1448/334] w-full overflow-hidden rounded-2xl bg-[#0e3531] shadow-[0_12px_32px_-16px_rgb(0_0_0/0.45)]">
      {/* Fallback: the banner's words on a dark-green wash (fixed colours: it's a picture in both themes). */}
      <div
        className={`absolute inset-0 flex flex-col justify-center gap-2 bg-[radial-gradient(120%_140%_at_85%_20%,#2f7a73_0%,#14483f_45%,#0b2d2a_100%)] px-5 sm:gap-3 sm:px-7 ${
          state === "ok" ? "invisible" : ""
        }`}
      >
        <p className="max-w-[70%] text-heading text-white sm:text-title xl:text-display">{t.banner.title}</p>
        <span aria-hidden className="h-1 w-12 rounded-full bg-[#7fd1c3]" />
        <p className="hidden max-w-[52%] text-small text-white/80 sm:line-clamp-2">{t.banner.subtitle}</p>
        <span className="absolute right-4 bottom-4 hidden items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-caption text-white sm:inline-flex">
          <MaskIcon name="lock-24-ink" size={14} />
          {t.privateStudy}
        </span>
      </div>
      {state !== "failed" && (
        // eslint-disable-next-line @next/next/no-img-element -- one small static picture
        <img
          ref={img}
          src={src}
          alt={state === "ok" ? t.banner.title : ""}
          fetchPriority="high"
          onLoad={() => setState("ok")}
          onError={() => setState("failed")}
          className={`absolute inset-0 size-full object-cover object-top transition-opacity duration-500 ${state === "ok" ? "opacity-100" : "opacity-0"}`}
        />
      )}
    </div>
  );
}

const STEP_TONES = ["bg-a-soft text-a-ink", "bg-b-soft text-b-ink", "bg-a-soft text-a-ink", "bg-ai-soft text-ai-ink"];

/** "How a session works": four steps; tap one to open its description (one open at a time). */
export function HowItWorks({ t }: { t: LoginCopy }) {
  const [open, setOpen] = useState(0);
  return (
    <section id="how" aria-labelledby="how-title" className="flex scroll-mt-24 flex-col gap-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="how-title" className="text-heading text-ink">
          {t.how.heading}
        </h2>
        <p className="text-body text-ink-3">{t.how.hint}</p>
      </div>
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
        {t.how.steps.map((s, i) => {
          const on = open === i;
          return (
            <li key={i} className="flex">
              <button
                type="button"
                aria-expanded={on}
                aria-controls={`how-step-${i}`}
                onClick={() => setOpen(on ? -1 : i)}
                className={`flex w-full flex-col gap-3 rounded-2xl border bg-surface p-4 text-left transition-[border-color,box-shadow] duration-200 lg:min-h-[136px] lg:p-5 ${focusRing} ${
                  on ? "border-a shadow-[0_0_0_1px_var(--color-a)]" : "border-border hover:border-ink-3"
                }`}
              >
                <span className="flex items-center gap-3">
                  <span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-label ${STEP_TONES[i]}`}>{i + 1}</span>
                  <span className="text-body font-semibold text-ink">{s.title}</span>
                </span>
                <span id={`how-step-${i}`} hidden={!on} className="text-small text-ink-2">
                  {s.body}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// Line drawings in the doodle style, a little bolder: teal = Partner A, peach = Partner B,
// lilac = the AI's heart between them. Decorative only.
const LINE = { fill: "none", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", vectorEffect: "non-scaling-stroke" } as const;

/** The illustration row above the footer: join together, talk it through, calm after. */
export function FrontIllustrations() {
  return (
    <div aria-hidden className="relative h-[120px] w-full sm:h-[150px] lg:h-[180px]">
      {/* Two kantha running stitches, peach over teal */}
      <svg className="absolute inset-x-0 bottom-2 h-12 w-full" viewBox="0 0 1000 48" preserveAspectRatio="none">
        <path {...LINE} className="stroke-b" strokeOpacity={0.55} strokeWidth={1.6} strokeDasharray="7 7" d="M0 18C160 4 300 30 470 22C640 14 800 2 1000 14" />
        <path {...LINE} className="stroke-a" strokeOpacity={0.55} strokeWidth={1.6} strokeDasharray="7 7" d="M0 30C180 18 330 42 500 34C680 26 820 16 1000 26" />
      </svg>

      <div className="absolute inset-x-0 bottom-6 flex items-end justify-around px-2 lg:bottom-8">
        {/* Holding hands */}
        <svg className="h-[72px] w-[84px] sm:h-[90px] sm:w-[105px] lg:h-[100px] lg:w-[120px]" viewBox="0 0 120 100">
          <circle {...LINE} className="stroke-a" cx="42" cy="18" r="9" />
          <path {...LINE} className="stroke-a" d="M42 27V60M42 60L33 84M42 60L50 84M42 38L30 52M42 38L58 50" />
          <circle {...LINE} className="stroke-b" cx="78" cy="20" r="9" />
          <path {...LINE} className="stroke-b" d="M78 29L76 60M76 60L68 84M76 60L84 84M78 40L60 50M78 40L88 54" />
          <path {...LINE} className="stroke-ink-3" strokeWidth={1.6} strokeDasharray="2 5" d="M14 92H108" />
        </svg>

        {/* A small spark */}
        <svg className="mb-2 hidden h-7 w-7 sm:block" viewBox="0 0 28 28">
          <path {...LINE} className="stroke-ai" strokeOpacity={0.7} strokeWidth={1.6} d="M14 3V9M14 19V25M3 14H9M19 14H25M6.5 6.5L10 10M18 18L21.5 21.5M21.5 6.5L18 10M10 18L6.5 21.5" />
        </svg>

        {/* Talking it through: two bubbles, a heart between, a small table */}
        <svg className="h-[78px] w-[140px] sm:h-[98px] sm:w-[176px] lg:h-[110px] lg:w-[200px]" viewBox="0 0 200 110">
          <rect {...LINE} className="fill-a-soft stroke-a" x="18" y="4" width="60" height="28" rx="14" />
          <path {...LINE} className="fill-a-soft stroke-a" d="M34 31L30 42L44 32" />
          <rect {...LINE} className="fill-b-soft stroke-b" x="122" y="6" width="60" height="28" rx="14" />
          <path {...LINE} className="fill-b-soft stroke-b" d="M166 33L172 44L156 34" />
          <path {...LINE} className="fill-ai-soft stroke-ai" d="M100 50C100 50 90 43 90 37C90 33 93 31 96 31C98 31 99.5 32.5 100 34C100.5 32.5 102 31 104 31C107 31 110 33 110 37C110 43 100 50 100 50Z" />
          <circle {...LINE} className="stroke-a" cx="54" cy="60" r="9" />
          <path {...LINE} className="stroke-a" d="M54 69C50 78 48 90 48 104M53 80L72 86" />
          <circle {...LINE} className="stroke-b" cx="146" cy="60" r="9" />
          <path {...LINE} className="stroke-b" d="M146 69C150 78 152 90 152 104M147 80L128 86" />
          <path {...LINE} className="stroke-ink-2" strokeWidth={1.8} d="M78 92H122M100 92V104" />
        </svg>

        <svg className="mb-2 hidden h-7 w-7 sm:block" viewBox="0 0 28 28">
          <path {...LINE} className="stroke-ai" strokeOpacity={0.7} strokeWidth={1.6} d="M14 3V9M14 19V25M3 14H9M19 14H25M6.5 6.5L10 10M18 18L21.5 21.5M21.5 6.5L18 10M10 18L6.5 21.5" />
        </svg>

        {/* Calm after: the sun rising behind two faces on a bench */}
        <svg className="h-[66px] w-[86px] sm:h-[84px] sm:w-[110px] lg:h-[100px] lg:w-[130px]" viewBox="0 0 130 100">
          <path {...LINE} className="fill-b-soft stroke-b" d="M28 70A37 37 0 0 1 102 70" />
          <path {...LINE} className="stroke-b" d="M65 14V22M30 30L36 36M100 30L94 36" />
          <circle {...LINE} className="fill-surface stroke-a" cx="53" cy="56" r="9" />
          <circle {...LINE} className="fill-surface stroke-b" cx="77" cy="56" r="9" />
          <path {...LINE} className="stroke-ink-2" strokeWidth={1.6} d="M60 68C63 71 67 71 70 68" />
          <path {...LINE} className="stroke-ink-2" strokeWidth={1.8} d="M16 72H114M26 72V84M104 72V84" />
        </svg>
      </div>
    </div>
  );
}
