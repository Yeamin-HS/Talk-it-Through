// Figma "TextField" (6:81): label, 52px field, optional helper text.
type Props = React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  helper?: string;
  trailing?: React.ReactNode; // e.g. a show/hide button inside the field
};

export function TextField({ label, helper, trailing, id, className = "", ...input }: Props) {
  const inputId = id ?? `field-${label.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <div className="flex w-full flex-col gap-1.5">
      <label htmlFor={inputId} className="text-label text-ink">
        {label}
      </label>
      <div className="flex h-[52px] w-full items-center rounded-xl border border-border bg-surface focus-within:border-ink-3">
        <input
          id={inputId}
          className={`h-full min-w-0 flex-1 rounded-xl bg-transparent px-4 text-body text-ink outline-none placeholder:text-ink-3 ${className}`}
          {...input}
        />
        {trailing}
      </div>
      {helper && <p className="text-small text-ink-3">{helper}</p>}
    </div>
  );
}
