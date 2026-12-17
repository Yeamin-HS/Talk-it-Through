// DESIGN.md §2 "Text area": radius 14, p 16, min height 96–150. A 1.5px
// teal border marks the user's own writing; 1px border otherwise. `shared`
// (both partners write in it, screen 15) is a 1.5px `action` border.
type Props = React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
  own?: boolean;
  shared?: boolean;
  minHeight?: number;
  ref?: React.Ref<HTMLTextAreaElement>; // React 19: passed through to the <textarea> (e.g. to keep the caret)
};

export function TextArea({ label, own = true, shared = false, minHeight = 110, id, className = "", ...rest }: Props) {
  const areaId = id ?? (label ? `area-${label.toLowerCase().replace(/\W+/g, "-")}` : undefined);
  return (
    <div className="flex w-full flex-col gap-2">
      {label && (
        <label htmlFor={areaId} className="text-label text-ink">
          {label}
        </label>
      )}
      <textarea
        id={areaId}
        style={{ minHeight }}
        className={`w-full resize-none rounded-[14px] bg-surface p-4 text-body text-ink outline-none placeholder:text-ink-3 ${
          shared ? "border-[1.5px] border-action" : own ? "border-[1.5px] border-a" : "border border-border focus:border-ink-3"
        } ${className}`}
        {...rest}
      />
    </div>
  );
}
