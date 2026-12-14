// The two-circle "pair" from Figma M05/W05 (node 9:289): you on the left, your
// partner on the right, joined by a dashed line. A partner who hasn't joined is
// a dashed outline. Drawn in code (same 170×72 geometry as the export) because
// either partner can start, so both colour orders are needed.
const FILL = { A: "#2f7a73", B: "#d9805f" } as const; // --color-a / --color-b
const SOFT = { A: "#dcefeb", B: "#fbe5da" } as const; // --color-a-soft / -b-soft
const INK = { A: "#1d5852", B: "#8e4529" } as const; // --color-a-ink / -b-ink

type Who = { role: "A" | "B"; label: string };

export function PresencePair({ me, partner, partnerJoined }: { me: Who; partner: Who; partnerJoined: boolean }) {
  const text = { fontSize: 22, fontWeight: 600, letterSpacing: -0.2 } as const;
  return (
    <svg width="170" height="72" viewBox="0 0 170 72" aria-hidden className="shrink-0">
      <path d="M50 36H52M120 36H118M58 36H62M68 36H72M78 36H82M88 36H92M98 36H102M108 36H112" stroke="#8b9490" strokeWidth="2" />
      <circle cx="36" cy="36" r="36" fill={FILL[me.role]} />
      <text x="36" y="44" textAnchor="middle" fill="#fff" style={text}>{me.label.charAt(0).toUpperCase()}</text>
      {partnerJoined ? (
        <circle cx="134" cy="36" r="36" fill={FILL[partner.role]} />
      ) : (
        <circle cx="134" cy="36" r="35" fill={SOFT[partner.role]} stroke={FILL[partner.role]} strokeWidth="2" strokeDasharray="6 5" />
      )}
      <text x="134" y="44" textAnchor="middle" fill={partnerJoined ? "#fff" : INK[partner.role]} style={text}>
        {partner.label.charAt(0).toUpperCase()}
      </text>
    </svg>
  );
}
