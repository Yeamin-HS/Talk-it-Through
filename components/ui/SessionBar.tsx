"use client";

import { Icon } from "./Icon";
import { SessionControls } from "./SessionControls";
import { SESSION_STEPS, StepProgress, type StepNames } from "./SessionSteps";

// DESIGN.md §2 "SessionBar (mobile)": sticky, white, bottom border, px 16, py 10.
// Row 1: Only you two · Help · Leave · Pause. Row 2: step, 6-segment progress, partner presence.
export function SessionBar({
  step,
  partnerLabel,
  partnerOnline,
  partnerStatus = partnerOnline ? "online" : "offline",
  stepLabel,
  steps = SESSION_STEPS,
  onHelp,
  onLeave,
  onPause,
}: {
  step: number; // 1–6 (1–4 in plan-together mode)
  steps?: StepNames;
  partnerLabel: string;
  partnerOnline: boolean;
  partnerStatus?: string; // e.g. "online", "joined"
  stepLabel?: string; // overrides the step's name, e.g. "Your plan" (M15)
  onHelp?: () => void;
  onLeave?: () => void;
  onPause?: () => void;
}) {
  return (
    <div className="sticky top-0 z-30 w-full border-b border-border bg-surface px-4 py-2.5 lg:hidden">
      <div className="flex items-center gap-2">
        <SessionControls onHelp={onHelp} onLeave={onLeave} onPause={onPause} />
      </div>
      <div className="mt-2.5 flex items-center gap-2.5 text-[13px] leading-[18px] text-ink-2">
        <span className="whitespace-nowrap">
          Step {step} of {steps.length} · {stepLabel ?? steps[step - 1]}
        </span>
        <StepProgress step={step} steps={steps} />
        <span className="flex items-center gap-1.5 whitespace-nowrap">
          <Icon name={partnerOnline ? "dot-8-ok" : "dot-8-neutral"} />
          {partnerLabel} {partnerStatus}
        </span>
      </div>
    </div>
  );
}
