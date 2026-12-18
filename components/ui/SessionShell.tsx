"use client";

import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { headerClass, useScrolled } from "./WebHeader";
import { SessionBar } from "./SessionBar";
import { SessionControls } from "./SessionControls";
import { SessionStepper, type StepNames } from "./SessionSteps";

// DESIGN.md §3 session layout.
//  Mobile: sticky SessionBar on top, then a 16px-padded column (gaps of 20).
//  Web (≥ lg): white header (logo · Only you two · Help · Leave · Pause) and three
//  columns, px 48, py 32, gaps 32: stepper rail 240 · main 600 · right rail 280.
//  The web header is sticky like WebHeader and ends with the theme toggle. (The mobile
//  SessionBar has no room for it: the theme is set from the Home and Settings bars.)
export function SessionShell({
  step,
  stepLabel,
  steps,
  partner,
  rightRail,
  onHelp,
  onLeave,
  onPause,
  children,
}: {
  step: number; // 1–6
  stepLabel?: string; // mobile bar only; the web stepper keeps the step names
  steps?: StepNames; // default: the six steps; plan-together mode has four
  partner: { label: string; online: boolean; status?: string };
  rightRail?: React.ReactNode; // e.g. <WhoIsHere/> and context Notes
  onHelp?: () => void;
  onLeave?: () => void;
  onPause?: () => void;
  children: React.ReactNode;
}) {
  const controls = { onHelp, onLeave, onPause };
  const scrolled = useScrolled();
  return (
    <>
      <SessionBar
        step={step}
        partnerLabel={partner.label}
        partnerOnline={partner.online}
        partnerStatus={partner.status}
        stepLabel={stepLabel}
        steps={steps}
        {...controls}
      />
      <header className={headerClass(scrolled)}>
        <Logo size={26} />
        <SessionControls placement="header" {...controls} />
        <span aria-hidden className="mx-1 h-6 w-px bg-border" />
        <ThemeToggle />
      </header>
      <div className="mx-auto flex w-full max-w-[480px] flex-col lg:max-w-[1280px] lg:flex-row lg:items-start lg:gap-8 lg:px-12 lg:py-8">
        <aside className="hidden lg:block">
          <SessionStepper step={step} steps={steps} />
        </aside>
        <main className="flex w-full flex-col gap-5 px-4 py-5 lg:w-[600px] lg:shrink-0 lg:p-0">{children}</main>
        {rightRail && <aside className="hidden w-[280px] shrink-0 flex-col gap-4 lg:flex">{rightRail}</aside>}
      </div>
    </>
  );
}
