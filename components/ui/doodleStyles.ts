// Shared stroke/fill styles for the background doodles (DoodleBackground, MobileDoodles).
// Colours come from the tokens (a-soft / b-soft / ai-soft fills, ink-3 strokes), so the
// doodles follow the dark theme.
export const INK = { className: "stroke-ink-3", strokeOpacity: 0.42, strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
export const TEAL = { className: "fill-a-soft stroke-ink-3", fillOpacity: 0.68, strokeOpacity: 0.42, strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
export const PEACH = { ...TEAL, className: "fill-b-soft stroke-ink-3" } as const;
export const LILAC = { ...TEAL, className: "fill-ai-soft stroke-ink-3" } as const;
