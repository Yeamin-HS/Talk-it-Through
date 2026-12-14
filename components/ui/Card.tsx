// The white rounded card used across the Figma screens.
export function Card({
  className = "",
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`w-full rounded-2xl border border-border bg-surface ${className}`} {...rest}>
      {children}
    </div>
  );
}
