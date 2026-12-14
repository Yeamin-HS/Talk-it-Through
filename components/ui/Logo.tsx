// Logo: two overlapping circles + wordmark. 30px mark on mobile, 26px in the web header.
export function Logo({ size = 30 }: { size?: 30 | 26 }) {
  const width = size === 30 ? 46.5 : 40.3;
  return (
    <span className="flex items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element -- static SVG */}
      <img src={`/brand/mark-${size}.svg`} width={width} height={size} alt="" aria-hidden />
      <span className="text-heading whitespace-nowrap text-ink">talk it through</span>
    </span>
  );
}
