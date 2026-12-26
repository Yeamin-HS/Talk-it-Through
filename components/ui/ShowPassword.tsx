import { Icon } from "./Icon";

/** The show/hide button inside a password TextField (its `trailing`). */
export function ShowPassword({ show, onToggle }: { show: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={show ? "Hide password" : "Show password"}
      aria-pressed={show}
      className="flex size-11 shrink-0 items-center justify-center rounded-xl"
    >
      <Icon name={show ? "eyeoff-24-ink" : "eye-24-ink"} />
    </button>
  );
}
