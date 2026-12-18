// The two-circle "pair" from Figma M05/W05 (node 9:289): you on the left, your
// partner on the right, joined by a dashed line. A partner who hasn't joined is
// a dashed outline. Drawn in code (same 170×72 geometry as the export) because
// either partner can start, so both colour orders are needed.
// Token classes (not hex), so the pair follows the dark theme.
const FILL = { A: "fill-a", B: "fill-b" } as const;
const STROKE = { A: "stroke-a", B: "stroke-b" } as const;
const SOFT = { A: "fill-a-soft", B: "fill-b-soft" } as const;
const INK = { A: "fill-a-ink", B: "fill-b-ink" } as const;

type Who = { role: "A" | "B"; label: string };

export function PresencePair({ me, partner, partnerJoined }: { me: Who; partner: Who; partnerJoined: boolean }) {
  const text = { fontSize: 22, fontWeight: 600, letterSpacing: -0.2 } as const;
  return (
    <svg width="170" height="72" viewBox="0 0 170 72" aria-hidden className="shrink-0">
      <path d="M50 36H52M120 36H118M58 36H62M68 36H72M78 36H82M88 36H92M98 36H102M108 36H112" className="stroke-ink-3" strokeWidth="2" />
      <circle cx="36" cy="36" r="36" className={FILL[me.role]} />
      <text x="36" y="44" textAnchor="middle" className="fill-surface" style={text}>{me.label.charAt(0).toUpperCase()}</text>
      {partnerJoined ? (
        <circle cx="134" cy="36" r="36" className={FILL[partner.role]} />
      ) : (
        <circle cx="134" cy="36" r="35" className={`${SOFT[partner.role]} ${STROKE[partner.role]}`} strokeWidth="2" strokeDasharray="6 5" />
      )}
      <text x="134" y="44" textAnchor="middle" className={partnerJoined ? "fill-surface" : INK[partner.role]} style={text}>
        {partner.label.charAt(0).toUpperCase()}
      </text>
    </svg>
  );
}
