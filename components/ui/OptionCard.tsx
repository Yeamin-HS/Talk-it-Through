import { MaskIcon, type IconName } from "./Icon";

// DESIGN.md §2 "Option (radio card)": radius 14, px 16, py 14, 40px icon circle,
// title 16 medium + description 14, 22px radio on the right.
// Selected = 2px teal border and an a-soft icon circle.
type Props = {
  name: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  title: string;
  description?: string;
  icon?: IconName; // drawn as a mask: teal when selected, grey otherwise
  disabled?: boolean;
};

export function OptionCard({ name, value, checked, onChange, title, description, icon, disabled }: Props) {
  return (
    <label
      className={`flex items-center gap-3.5 rounded-[14px] bg-surface ${
        checked ? "border-2 border-a px-[15px] py-[13px]" : "border border-border px-4 py-3.5"
      } ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} disabled={disabled} className="peer sr-only" />
      {icon && (
        <span
          className={`flex size-10 shrink-0 items-center justify-center rounded-full ${
            checked ? "bg-a-soft text-a-ink" : "bg-surface-2 text-ink-2"
          }`}
        >
          <MaskIcon name={icon} size={20} />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body font-medium text-ink">{title}</span>
        {description && <span className="text-small text-ink-2">{description}</span>}
      </span>
      <span
        aria-hidden
        className={`flex size-[22px] shrink-0 items-center justify-center rounded-full border-2 peer-focus-visible:ring-2 peer-focus-visible:ring-ink-3 ${
          checked ? "border-a" : "border-ink-3"
        }`}
      >
        {checked && <span className="size-2.5 rounded-full bg-a" />}
      </span>
    </label>
  );
}
