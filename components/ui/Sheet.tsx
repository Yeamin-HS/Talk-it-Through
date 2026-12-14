"use client";

import { useEffect, useRef } from "react";

// DESIGN.md §3 "Sheets": mobile bottom sheet (radius 24 on top, 40×4 handle,
// 50% scrim); on web a centred 520px modal.
export function Sheet({
  open,
  onClose,
  label,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    panel.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-scrim lg:items-center" onClick={onClose}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl bg-surface px-4 pt-3 pb-6 outline-none lg:w-[520px] lg:rounded-3xl lg:p-8"
      >
        <span aria-hidden className="mx-auto mb-5 block h-1 w-10 rounded-full bg-border lg:hidden" />
        {children}
      </div>
    </div>
  );
}
