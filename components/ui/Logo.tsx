// Logo: two overlapping circles + wordmark. 30px mark on mobile, 26px in the web header.
// The mark is drawn inline (same geometry as public/brand/mark-*.svg) so that, inside a
// `group` link, the two circles lean together on hover.
export function Logo({ size = 30 }: { size?: 30 | 26 }) {
  const width = size === 30 ? 46.5 : 40.3;
  const r = size / 2;
  const move = "transition-transform duration-300 ease-out motion-reduce:transition-none";
  return (
    <span className="flex items-center gap-2.5">
      <svg width={width} height={size} viewBox={`0 0 ${width} ${size}`} aria-hidden className="shrink-0 overflow-visible">
        <circle cx={r} cy={r} r={r} className={`fill-a ${move} group-hover:translate-x-[2px]`} />
        <circle cx={width - r} cy={r} r={r} fillOpacity={0.85} className={`fill-b ${move} group-hover:-translate-x-[2px]`} />
      </svg>
      <span className="text-heading whitespace-nowrap text-ink">talk it through</span>
    </span>
  );
}
