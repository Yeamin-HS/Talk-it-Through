// A rotating ring for "the AI is working". It takes the text colour (currentColor),
// so it follows the light and dark tokens. Always pair it with words that say what
// is happening (spec §10: never just a spinner), so it is hidden from screen readers.
// With reduced motion it turns slowly instead of stopping, so it still shows progress.
export function Spinner({ size = 18, stroke = 2, className = "" }: { size?: number; stroke?: number; className?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      fill="none"
      className={`shrink-0 animate-spin motion-reduce:animate-[spin_3s_linear_infinite] ${className}`}
    >
      <circle cx={size / 2} cy={size / 2} r={r} stroke="currentColor" strokeOpacity={0.2} strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke="currentColor"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${c * 0.3} ${c}`}
      />
    </svg>
  );
}
