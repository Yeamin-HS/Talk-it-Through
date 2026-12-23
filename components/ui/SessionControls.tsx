import { MaskIcon } from "./Icon";

// "Only you two" + Help + Leave + Pause (spec §7.3 "always visible in the room").
// Used in the mobile SessionBar and the right side of the web session header.
export function OnlyYouTwo() {
  return (
    <span className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-a-soft px-3 text-small font-medium text-a-ink">
      <MaskIcon name="lock-24-ink" size={16} />
      Only you two
    </span>
  );
}

function RoundButton({ label, onClick, children }: { label: string; onClick?: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-ink transition duration-200 hover:border-ink-3 hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-a focus-visible:ring-offset-2 focus-visible:ring-offset-bg focus-visible:outline-none active:scale-90"
    >
      {children}
    </button>
  );
}

export function SessionControls({
  onHelp,
  onLeave,
  onPause,
  placement = "bar",
}: {
  onHelp?: () => void;
  onLeave?: () => void;
  onPause?: () => void;
  /** "bar": chip left, buttons right (mobile). "header": all on the right (web). */
  placement?: "bar" | "header";
}) {
  return (
    <>
      {placement === "header" && <span className="flex-1" />}
      <OnlyYouTwo />
      {placement === "bar" && <span className="flex-1" />}
      <RoundButton label="Help" onClick={onHelp}>
        <MaskIcon name="help-24-ink" size={20} />
      </RoundButton>
      <RoundButton label="Leave" onClick={onLeave}>
        <MaskIcon name="leave-24-ink" size={20} />
      </RoundButton>
      {onPause && <button
        type="button"
        onClick={onPause}
        className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-action px-4 text-body font-semibold text-action-ink shadow-sm transition duration-200 hover:-translate-y-px hover:shadow-md focus-visible:ring-2 focus-visible:ring-a focus-visible:ring-offset-2 focus-visible:ring-offset-bg focus-visible:outline-none active:translate-y-0 active:scale-95"
      >
        <MaskIcon name="pause-24-ink" size={16} />
        Pause
      </button>}
    </>
  );
}
