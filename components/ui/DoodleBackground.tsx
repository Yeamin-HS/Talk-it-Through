"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

// Decorative background for every screen except login: a faint paper grain, soft
// hand-drawn doodles (two people talking it through: speech bubbles, a mended heart,
// a pinky promise, two teacups, a vine, puzzle pieces, birds, a letter, sunrise, a
// couple walking, the moon, a padlock for "only you two") and kantha running stitches.
//
// Background only: fixed behind all content (z -1), no pointer events, hidden from
// screen readers, and never above the UI. Colours come from the design tokens
// (a-soft / b-soft / ai-soft fills, ink-3 strokes). Web: the gutters and the open area at
// the bottom, with a gentle float and a 2–6 px pointer parallax. Mobile: a smaller, much
// fainter set tucked mostly off-screen at the side edges, so they only peek into the 16px
// margins and never sit behind the text you're reading (nothing across the middle or the
// bottom, where the actions are); fainter still in the session room. Everything is still
// with prefers-reduced-motion.
// Hidden on /login, and on any screen that marks itself with [data-hide-doodles]
// (the safety stop screens, where playful drawings would be out of place).

const INK = { className: "stroke-ink-3", strokeOpacity: 0.42, strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const TEAL = { className: "fill-a-soft stroke-ink-3", fillOpacity: 0.68, strokeOpacity: 0.42, strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const PEACH = { ...TEAL, className: "fill-b-soft stroke-ink-3" } as const;
const LILAC = { ...TEAL, className: "fill-ai-soft stroke-ink-3" } as const;

/** One doodle: `place` positions it (mobile first, `lg:` for web); `depth` = parallax px. */
function Doodle({ place, depth, children }: { place: string; depth: number; children: React.ReactNode }) {
  return (
    <div className={`doodle-parallax absolute ${place}`} data-parallax={depth}>
      {children}
    </div>
  );
}

export function DoodleBackground() {
  const pathname = usePathname();
  const layer = useRef<HTMLDivElement>(null);

  // Pointer parallax: web only (a fine pointer), never with reduced motion.
  useEffect(() => {
    const el = layer.current;
    if (!el || !matchMedia("(pointer: fine)").matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const items = [...el.querySelectorAll<HTMLElement>(".doodle-parallax")];
    let raf = 0;
    let x = 0;
    let y = 0;
    const apply = () => {
      raf = 0;
      for (const it of items) {
        const d = Number(it.dataset.parallax ?? 3);
        it.style.transform = `translate3d(${(x * d).toFixed(2)}px, ${(y * d).toFixed(2)}px, 0)`;
      }
    };
    const onMove = (e: PointerEvent) => {
      x = (e.clientX / innerWidth - 0.5) * 2;
      y = (e.clientY / innerHeight - 0.5) * 2;
      raf ||= requestAnimationFrame(apply);
    };
    addEventListener("pointermove", onMove, { passive: true });
    return () => {
      removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, [pathname]);

  if (pathname?.startsWith("/login")) return null;
  const room = !!pathname?.startsWith("/session/") && pathname !== "/session/new"; // the session (chat) screens

  return (
    <div ref={layer} aria-hidden className="doodles pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {/* Faint paper grain */}
      <svg className="absolute inset-0 h-full w-full opacity-[0.038]">
        <filter id="doodle-paper-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.82" numOctaves="3" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#doodle-paper-grain)" />
      </svg>

      {/* Mobile: faint, and fainter in the session room, where people read and write the most. */}
      <div className={`absolute inset-0 lg:opacity-100 ${room ? "opacity-30" : "opacity-45"}`}>
        {/* Two speech bubbles: talking it through */}
        {/* Web: smaller until 2xl, so it stays in the gutter beside headings that start 80px in. */}
        <Doodle place="top-[92px] -left-9 lg:top-[96px] lg:left-2 2xl:top-[104px] 2xl:left-6" depth={4}>
          <svg className="doodle-float-a h-[47px] w-[57px] lg:h-[52px] lg:w-[64px] 2xl:h-[72px] 2xl:w-[88px]" viewBox="0 0 88 72" fill="none">
            <path {...TEAL} d="M14 14C14 10.6863 16.6863 8 20 8H50C53.3137 8 56 10.6863 56 14V32C56 35.3137 53.3137 38 50 38H28L18 45V38H20C16.6863 38 14 35.3137 14 32V14Z" />
            <path {...LILAC} fillOpacity={0.72} strokeOpacity={0.45} d="M32 28C32 24.6863 34.6863 22 38 22H68C71.3137 22 74 24.6863 74 28V46C74 49.3137 71.3137 52 68 52H64V59L54 52H38C34.6863 52 32 49.3137 32 46V28Z" />
          </svg>
        </Doodle>

        {/* Kantha stitch down the left gutter (web) */}
        <svg className="absolute top-[188px] left-12 hidden h-[140px] w-12 xl:block" viewBox="0 0 48 140" fill="none">
          <path {...INK} strokeOpacity={0.34} strokeWidth={1.4} strokeDasharray="5 7" d="M26 4C14 42 36 92 22 136" />
        </svg>

        {/* A mended heart with running stitches */}
        <Doodle place="top-[46%] -right-8 lg:top-[336px] lg:right-auto lg:left-8" depth={5}>
          <svg className="doodle-float-b h-[46px] w-[48px] lg:h-[72px] lg:w-[76px]" viewBox="0 0 76 72" fill="none">
            <path {...PEACH} fillOpacity={0.7} d="M38 59C38 59 13 43.5 13 26.5C13 18.8 19.2 13 26.5 13C31.4 13 35.7 15.7 38 19.6C40.3 15.7 44.6 13 49.5 13C56.8 13 63 18.8 63 26.5C63 43.5 38 59 38 59Z" />
            <path {...INK} strokeOpacity={0.38} strokeWidth={1.3} strokeDasharray="3 3" d="M38 20.5C36.5 29 39.5 38 38 54" />
            <path {...INK} strokeOpacity={0.46} strokeWidth={1.5} d="M33.5 26L42.5 27.5M34 34L42 35.5M34.5 42L41.5 43.5" />
          </svg>
        </Doodle>

        {/* Two hands, a pinky promise */}
        <Doodle place="top-[70%] -left-10 lg:top-[496px] lg:left-6" depth={4}>
          <svg className="doodle-float-f h-[42px] w-[63px] lg:h-16 lg:w-24" viewBox="0 0 96 64" fill="none">
            <path {...PEACH} fillOpacity={0.62} d="M10 38C18 35 28 33 36 33C41 33 45 30 47 26C48.5 23 51 23 52 26C53 29 50 34 45 37C39 40 31 43 24 46" />
            <path {...TEAL} fillOpacity={0.62} d="M86 38C78 35 68 33 60 33C55 33 51 30 49 26C47.5 23 45 23 44 26C43 29 46 34 51 37C57 40 65 43 72 46" />
            <path {...INK} strokeOpacity={0.38} strokeWidth={1.4} d="M48 12V16M41 15L43.5 17.5M55 15L52.5 17.5" />
          </svg>
        </Doodle>

        {/* Two teacups with soft steam */}
        <Doodle place="bottom-[132px] -right-9 lg:right-auto lg:bottom-[84px] lg:left-8" depth={3}>
          <svg className="doodle-float-c h-[47px] w-[63px] lg:h-[72px] lg:w-24" viewBox="0 0 98 72" fill="none">
            <path {...PEACH} d="M14 36H40V46C40 53.1797 34.1797 59 27 59C19.8203 59 14 53.1797 14 46V36Z" />
            <path {...INK} d="M40 39H44C46.7614 39 49 41.2386 49 44C49 46.7614 46.7614 49 44 49H39.5" />
            <path {...TEAL} d="M56 38H80V47C80 53.6274 74.6274 59 68 59C61.3726 59 56 53.6274 56 47V38Z" />
            <path {...INK} d="M80 41H83.5C86 41 88 43 88 45.5C88 48 86 50 83.5 50H79.5" />
            <path {...INK} strokeOpacity={0.36} strokeWidth={1.4} d="M23 30C21.5 26 24.5 23 23 19M30 29C28.5 25.5 31.5 22 30 18M64 32C62.5 28 65.5 25 64 21M72 31C70.5 27.5 73.5 24 72 20" />
          </svg>
        </Doodle>

        {/* A thin climbing vine that draws in once */}
        <Doodle place="top-[64px] -right-8 lg:top-20 lg:right-5" depth={2}>
          <svg className="h-[160px] w-[52px] lg:h-[250px] lg:w-20" viewBox="0 0 82 250" fill="none">
            <path {...INK} className="vine-stem stroke-ink-3" d="M54 8C44 40 62 72 48 106C36 135 58 168 44 202C37 220 42 234 46 244" />
            {[
              "M50 38C40 34 33 26 36 18C45 20 51 28 50 38Z",
              "M54 74C64 68 72 62 70 53C61 55 54 63 54 74Z",
              "M44 118C34 114 26 107 28 98C37 100 44 108 44 118Z",
              "M51 162C61 156 69 149 67 140C58 142 51 151 51 162Z",
              "M43 206C33 202 27 195 29 187C37 189 43 197 43 206Z",
            ].map((d) => (
              <path key={d} {...TEAL} className="vine-leaf fill-a-soft stroke-ink-3" strokeOpacity={0.4} strokeWidth={1.5} d={d} />
            ))}
          </svg>
        </Doodle>

        {/* Two puzzle pieces fitting together (web) */}
        <Doodle place="hidden xl:block top-[384px] right-6" depth={6}>
          <svg className="doodle-float-d h-[68px] w-[92px]" viewBox="0 0 92 68" fill="none">
            <path {...LILAC} fillOpacity={0.7} d="M14 18H40V27C43.5 27 46 29.5 46 33C46 36.5 43.5 39 40 39V48H14V18Z" />
            <path {...TEAL} fillOpacity={0.7} d="M44 18H72V48H44V39C47.5 39 50 36.5 50 33C50 29.5 47.5 27 44 27V18Z" />
          </svg>
        </Doodle>

        {/* Two small birds on a twig (web) */}
        <Doodle place="hidden xl:block top-[536px] right-6" depth={4}>
          <svg className="doodle-float-a h-16 w-[88px]" viewBox="0 0 88 64" fill="none">
            <path {...INK} d="M12 46C34 42 56 44 76 38" />
            <path {...PEACH} strokeWidth={1.5} d="M26 42C24 34 29 27 36 28C41 29 43 34 40 41" />
            <path {...INK} strokeWidth={1.4} d="M39 30L43 29L40 32" />
            <path {...TEAL} strokeWidth={1.5} d="M62 39C63 31 58 24 51 26C47 27 45 32 48 39" />
            <path {...INK} strokeWidth={1.4} d="M48 28L44 27L47 30" />
          </svg>
        </Doodle>

        {/* A folded letter, a shared note (web) */}
        <Doodle place="hidden lg:block bottom-[120px] left-[13%]" depth={3}>
          <svg className="doodle-float-b h-12 w-16" viewBox="0 0 64 48" fill="none">
            <rect {...LILAC} fillOpacity={0.66} strokeWidth={1.5} x="10" y="10" width="44" height="28" rx="4" />
            <path {...INK} strokeWidth={1.5} d="M11 12L32 27L53 12" />
          </svg>
        </Doodle>

        {/* The sun rising over soft hills: calm after a hard talk */}
        <Doodle place="hidden lg:block lg:bottom-10 lg:left-[26%]" depth={4}>
          <svg className="doodle-float-e h-[47px] w-[86px] lg:h-[68px] lg:w-[124px]" viewBox="0 0 124 68" fill="none">
            <path {...PEACH} fillOpacity={0.72} d="M42 40C42 28.9543 50.9543 20 62 20C73.0457 20 82 28.9543 82 40" />
            <path {...INK} strokeOpacity={0.38} strokeWidth={1.4} d="M62 11V15M39 19L42 22M85 19L82 22M30 34H35M89 34H94" />
            <path {...INK} strokeOpacity={0.44} d="M12 48C26 39 42 41 58 48C74 55 92 40 112 47" />
            <path {...INK} strokeOpacity={0.36} strokeWidth={1.4} d="M22 57C44 51 68 59 102 55" />
          </svg>
        </Doodle>

        {/* Two people walking hand in hand (abstract, no faces) */}
        <Doodle place="hidden lg:block lg:bottom-12 lg:left-[47%]" depth={5}>
          <svg className="doodle-float-b h-[53px] w-16 lg:h-20 lg:w-24" viewBox="0 0 96 80" fill="none">
            <circle {...TEAL} strokeOpacity={0.44} cx="33" cy="18" r="6" />
            <path {...TEAL} strokeOpacity={0.44} d="M25 46C25 35 28 28 33 28C38 28 41 35 41 46H25Z" />
            <path {...INK} strokeOpacity={0.44} d="M26 34L19 44M30 46L25 66M36 46L41 65" />
            <circle {...PEACH} strokeOpacity={0.44} cx="63" cy="19" r="6" />
            <path {...PEACH} strokeOpacity={0.44} d="M55 46C55 35 58 28 63 28C68 28 71 35 71 46H55Z" />
            <path {...INK} strokeOpacity={0.44} d="M70 34L77 44M60 46L55 65M66 46L71 66" />
            <path {...INK} strokeOpacity={0.46} d="M40 34L48 41L56 34" />
          </svg>
        </Doodle>

        {/* A crescent moon and two small stars (web) */}
        <Doodle place="hidden lg:block bottom-[104px] right-[32%]" depth={3}>
          <svg className="doodle-float-c h-14 w-16" viewBox="0 0 64 56" fill="none">
            <path {...LILAC} strokeWidth={1.5} d="M34 12C24 13 17 21 17 31C17 41 25 48 35 48C39 48 43 46.5 46 44C38 45 31 39 31 30C31 22 35 16 41 13.5C38.8 12.5 36.4 12 34 12Z" />
            <path {...INK} strokeOpacity={0.4} strokeWidth={1.4} d="M47 18V22M45 20H49M52 28V31M50.5 29.5H53.5" />
          </svg>
        </Doodle>

        {/* A small padlock and key: "only you two" (web) */}
        <Doodle place="hidden lg:block bottom-12 right-[13%]" depth={5}>
          <svg className="doodle-float-f h-16 w-[88px]" viewBox="0 0 88 64" fill="none">
            <path {...INK} strokeOpacity={0.44} d="M22 28V21C22 16.0294 26.0294 12 31 12C35.9706 12 40 16.0294 40 21V28" />
            <rect {...TEAL} fillOpacity={0.7} strokeOpacity={0.44} x="17" y="28" width="28" height="22" rx="5" />
            <circle {...INK} strokeOpacity={0.46} strokeWidth={1.4} cx="31" cy="38" r="2.2" />
            <path {...INK} strokeOpacity={0.46} strokeWidth={1.4} d="M31 40.5V44" />
            <circle {...PEACH} strokeWidth={1.5} cx="64" cy="34" r="5.5" />
            <path {...INK} strokeWidth={1.5} d="M64 39.5V52M64 47H68.5M64 51H67.5" />
          </svg>
        </Doodle>

        {/* Kantha running stitch along the bottom */}
        <svg className="absolute hidden lg:block lg:bottom-6 lg:left-[9%] lg:h-10 lg:w-[82%]" viewBox="0 0 1000 42" preserveAspectRatio="none" fill="none">
          <path {...INK} strokeOpacity={0.34} strokeWidth={1.4} strokeDasharray="6 8" vectorEffect="non-scaling-stroke" d="M20 26C180 8 340 34 510 20C680 6 820 32 970 16" />
        </svg>
      </div>
    </div>
  );
}
