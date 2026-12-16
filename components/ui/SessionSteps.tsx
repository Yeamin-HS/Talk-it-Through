import { MaskIcon } from "./Icon";

// The six session steps (DESIGN.md §2 SessionBar, §3 web left rail).
export const SESSION_STEPS = ["Check-in", "Your side", "A question", "Your summary", "Shared view", "Next step"] as const;

/** Mobile progress: 6 segments, 4px tall; done = teal, todo = border. Takes the free
 *  space in the row; segments are up to 14px and shrink when the step label is long. */
export function StepProgress({ step }: { step: number }) {
  return (
    <span className="flex min-w-0 flex-1 gap-1" aria-hidden>
      {SESSION_STEPS.map((_, i) => (
        <span key={i} className={`h-1 min-w-1 max-w-3.5 flex-1 rounded-full ${i < step ? "bg-a" : "bg-border"}`} />
      ))}
    </span>
  );
}

/** Web left rail (240): "THIS SESSION" card with a vertical stepper.
 *  Done = teal circle with a check; current = action circle with its number; todo = outlined. */
export function SessionStepper({ step }: { step: number }) {
  return (
    <nav aria-label="Session steps" className="w-[240px] shrink-0 rounded-2xl border border-border bg-surface p-5">
      <p className="text-overline text-ink-3">THIS SESSION</p>
      <ol className="mt-4 flex flex-col gap-4">
        {SESSION_STEPS.map((label, i) => {
          const n = i + 1;
          const state = n < step ? "done" : n === step ? "current" : "todo";
          return (
            <li key={label} className="flex items-center gap-3" aria-current={state === "current" ? "step" : undefined}>
              <span
                className={`flex size-7 shrink-0 items-center justify-center rounded-full text-small ${
                  state === "done"
                    ? "bg-a text-white"
                    : state === "current"
                      ? "bg-action text-action-ink"
                      : "border border-border text-ink-3"
                }`}
              >
                {state === "done" ? <MaskIcon name="check-24-ink" size={16} /> : n}
              </span>
              <span
                className={`text-body ${
                  state === "todo" ? "text-ink-3" : state === "current" ? "font-semibold text-ink" : "text-ink"
                }`}
              >
                {label}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
