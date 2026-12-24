"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { INK, PEACH, TEAL } from "./doodleStyles";

// Mobile (< lg) background doodles that sit only in the empty space of the page, never
// behind a card, a text box or any text. The page's <main> is measured: everything in
// it that paints (a background, a border, text, inputs, images) makes a "band", and the
// doodles go in the space between bands and below the last one:
//  · a short kantha running stitch in each gap between two full-width blocks (cards,
//    paragraphs), with a small heart or teacups beside it when the gap is roomy;
//  · at the bottom of the page, under the last card: the couple walking hand in hand,
//    the sunrise and a long stitch line. A 96px spacer at the end of the page (body is a
//    flex column, so `order-last`) keeps room for them even when the cards fill the screen.
// They scroll with the page (page coordinates, not fixed), are re-measured whenever the
// layout changes, stay faint, take no clicks and are hidden from screen readers. The
// .doodles class means [data-hide-doodles] screens hide them too (globals.css).

type Box = { top: number; bottom: number; left: number; right: number };
type Spot =
  | { kind: "stitch"; x: number; y: number; w: number; flip: boolean }
  | { kind: "heart" | "cups"; x: number; y: number }
  | { kind: "walk" | "sun"; x: number; y: number };

const SIZE = { heart: [30, 28], cups: [46, 34], walk: [64, 53], sun: [86, 47] } as const;
const STITCH_H = 10;

const SELF_PAINTING = new Set(["IMG", "svg", "INPUT", "TEXTAREA", "SELECT", "BUTTON", "CANVAS", "VIDEO"]);

/** The boxes in `main` that actually paint something (not plain layout wrappers). */
function paintedBoxes(main: Element): Box[] {
  const out: Box[] = [];
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_ELEMENT);
  for (let el = walker.currentNode as Element | null; el; el = walker.nextNode() as Element | null) {
    if (el.closest("svg") && el.tagName !== "svg") continue; // the svg itself counts
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "contents") continue;
    const paints =
      SELF_PAINTING.has(el.tagName) ||
      (cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent") ||
      ["Top", "Right", "Bottom", "Left"].some((s) => parseFloat(cs.getPropertyValue(`border-${s.toLowerCase()}-width`)) > 0 && cs.getPropertyValue(`border-${s.toLowerCase()}-style`) !== "none") ||
      [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
    if (paints) out.push({ top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left, right: r.right });
  }
  return out;
}

/** Merges boxes that overlap vertically into horizontal bands. */
function bands(boxes: Box[]): Box[] {
  const sorted = [...boxes].sort((a, b) => a.top - b.top);
  const out: Box[] = [];
  for (const b of sorted) {
    const last = out[out.length - 1];
    if (last && b.top <= last.bottom + 2) {
      last.bottom = Math.max(last.bottom, b.bottom);
      last.left = Math.min(last.left, b.left);
      last.right = Math.max(last.right, b.right);
    } else out.push({ ...b });
  }
  return out;
}

function layout(): Spot[] {
  const main = [...document.querySelectorAll("main")].find((m) => m.getBoundingClientRect().height > 0);
  if (!main) return [];
  const rows = bands(paintedBoxes(main));
  if (!rows.length) return [];
  const left = Math.min(...rows.map((r) => r.left));
  const right = Math.max(...rows.map((r) => r.right));
  const colW = right - left;
  const wide = (r: Box) => r.right - r.left >= colW * 0.6;
  const spots: Spot[] = [];

  // Gaps between two full-width blocks: a short stitch, alternating left and right.
  let n = 0;
  for (let i = 0; i + 1 < rows.length; i++) {
    const a = rows[i];
    const b = rows[i + 1];
    const gap = b.top - a.bottom;
    if (gap < 14 || !wide(a) || !wide(b)) continue;
    const mid = a.bottom + gap / 2;
    const w = Math.min(150, colW * 0.42);
    const side = n++ % 2 === 0;
    const x = side ? left + colW * 0.08 : right - colW * 0.08 - w;
    if (gap >= 44) {
      // Roomy: a small heart or teacups at the other end of the stitch.
      const kind = side ? "cups" : "heart";
      const [mw, mh] = SIZE[kind];
      spots.push({ kind, x: side ? x + w + 14 : x - mw - 14, y: mid - mh / 2 });
    }
    spots.push({ kind: "stitch", x, y: mid - STITCH_H / 2, w, flip: !side });
  }

  // Below the last block: the walking couple, the sunrise, a long stitch line.
  // The body's own box, not scrollHeight: that counts these doodles too, so after a long
  // page (login) a short one could never shrink back.
  const end = Math.max(document.body.getBoundingClientRect().bottom + scrollY, innerHeight) - 10;
  const start = rows[rows.length - 1].bottom + 10;
  const room = end - start;
  const line = { kind: "stitch" as const, x: left + colW * 0.06, y: end - STITCH_H - 4, w: colW * 0.88, flip: false };
  if (room >= 80) {
    const base = line.y - 4;
    spots.push({ kind: "sun", x: left + colW * 0.08, y: base - SIZE.sun[1] });
    spots.push({ kind: "walk", x: left + colW * 0.64, y: base - SIZE.walk[1] });
    spots.push(line);
  } else if (room >= 24) {
    spots.push({ ...line, y: start + room / 2 - STITCH_H / 2 });
  }
  return spots;
}

function Motif({ spot }: { spot: Spot }) {
  const style = { left: spot.x, top: spot.y } as const;
  switch (spot.kind) {
    case "stitch":
      return (
        <svg className="absolute" style={{ ...style, width: spot.w, height: STITCH_H }} viewBox="0 0 200 10" preserveAspectRatio="none" fill="none">
          <path {...INK} strokeOpacity={0.4} strokeWidth={1.4} strokeDasharray="5 6" vectorEffect="non-scaling-stroke" d={spot.flip ? "M2 4C50 9 100 1 150 6C170 8 185 5 198 4" : "M2 6C30 2 70 9 110 4C150 0 180 7 198 5"} />
        </svg>
      );
    case "heart":
      return (
        <svg className="absolute" style={{ ...style, width: SIZE.heart[0], height: SIZE.heart[1] }} viewBox="13 11 50 50" fill="none">
          <path {...PEACH} fillOpacity={0.7} d="M38 59C38 59 13 43.5 13 26.5C13 18.8 19.2 13 26.5 13C31.4 13 35.7 15.7 38 19.6C40.3 15.7 44.6 13 49.5 13C56.8 13 63 18.8 63 26.5C63 43.5 38 59 38 59Z" />
          <path {...INK} strokeOpacity={0.38} strokeWidth={1.3} strokeDasharray="3 3" d="M38 20.5C36.5 29 39.5 38 38 54" />
        </svg>
      );
    case "cups":
      return (
        <svg className="absolute" style={{ ...style, width: SIZE.cups[0], height: SIZE.cups[1] }} viewBox="12 16 78 45" fill="none">
          <path {...PEACH} d="M14 36H40V46C40 53.1797 34.1797 59 27 59C19.8203 59 14 53.1797 14 46V36Z" />
          <path {...INK} d="M40 39H44C46.7614 39 49 41.2386 49 44C49 46.7614 46.7614 49 44 49H39.5" />
          <path {...TEAL} d="M56 38H80V47C80 53.6274 74.6274 59 68 59C61.3726 59 56 53.6274 56 47V38Z" />
          <path {...INK} d="M80 41H83.5C86 41 88 43 88 45.5C88 48 86 50 83.5 50H79.5" />
          <path {...INK} strokeOpacity={0.36} strokeWidth={1.4} d="M23 30C21.5 26 24.5 23 23 19M64 32C62.5 28 65.5 25 64 21" />
        </svg>
      );
    case "walk":
      return (
        <svg className="absolute" style={{ ...style, width: SIZE.walk[0], height: SIZE.walk[1] }} viewBox="0 0 96 80" fill="none">
          <circle {...TEAL} strokeOpacity={0.44} cx="33" cy="18" r="6" />
          <path {...TEAL} strokeOpacity={0.44} d="M25 46C25 35 28 28 33 28C38 28 41 35 41 46H25Z" />
          <path {...INK} strokeOpacity={0.44} d="M26 34L19 44M30 46L25 66M36 46L41 65" />
          <circle {...PEACH} strokeOpacity={0.44} cx="63" cy="19" r="6" />
          <path {...PEACH} strokeOpacity={0.44} d="M55 46C55 35 58 28 63 28C68 28 71 35 71 46H55Z" />
          <path {...INK} strokeOpacity={0.44} d="M70 34L77 44M60 46L55 65M66 46L71 66" />
          <path {...INK} strokeOpacity={0.46} d="M40 34L48 41L56 34" />
        </svg>
      );
    case "sun":
      return (
        <svg className="absolute" style={{ ...style, width: SIZE.sun[0], height: SIZE.sun[1] }} viewBox="0 0 124 68" fill="none">
          <path {...PEACH} fillOpacity={0.72} d="M42 40C42 28.9543 50.9543 20 62 20C73.0457 20 82 28.9543 82 40" />
          <path {...INK} strokeOpacity={0.38} strokeWidth={1.4} d="M62 11V15M39 19L42 22M85 19L82 22M30 34H35M89 34H94" />
          <path {...INK} strokeOpacity={0.44} d="M12 48C26 39 42 41 58 48C74 55 92 40 112 47" />
        </svg>
      );
  }
}

export function MobileDoodles() {
  const pathname = usePathname();
  const [spots, setSpots] = useState<Spot[] | null>(null); // null: no <main> (e.g. Pause)
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mobile = matchMedia("(max-width: 1023.98px)");
    let raf = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = "";
    const measure = () => {
      raf = 0;
      const hasMain = !!document.querySelector("main");
      const next = mobile.matches && hasMain ? layout() : null;
      const key = JSON.stringify(next?.map((s) => ({ ...s, x: Math.round(s.x), y: Math.round(s.y) })) ?? null);
      if (key !== last) { // re-render only when something moved
        last = key;
        setSpots(next);
      }
    };
    // Layout changes come in bursts (polling, typing, fonts): measure once they settle.
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => (raf ||= requestAnimationFrame(measure)), 120);
    };
    schedule();
    const ro = new ResizeObserver(schedule);
    ro.observe(document.body);
    // Ignore this layer's own updates (they'd loop).
    const mo = new MutationObserver((records) => records.some((r) => !layer.current?.contains(r.target)) && schedule());
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "hidden"] });
    mobile.addEventListener("change", schedule);
    document.fonts?.ready.then(schedule);
    return () => {
      ro.disconnect();
      mo.disconnect();
      mobile.removeEventListener("change", schedule);
      clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [pathname]);

  if (pathname?.startsWith("/login")) return null; // like DoodleBackground

  return (
    <>
      {/* h-0: the layer itself never makes the page taller. */}
      <div ref={layer} aria-hidden className="doodles pointer-events-none absolute inset-x-0 top-0 -z-10 h-0 opacity-50 lg:hidden">
        {spots?.map((s, i) => (
          <Motif key={`${s.kind}-${i}`} spot={s} />
        ))}
      </div>
      {/* Room under the last card for the bottom doodles (mobile pages with a <main> only). */}
      {spots && <div aria-hidden className="doodles order-last h-24 shrink-0 lg:hidden" />}
    </>
  );
}
