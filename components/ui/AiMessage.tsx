import { Avatar } from "./Avatar";

// DESIGN.md §2 "AI message": AI avatar + lilac bubble (radius 16, 4px top-left).
export function AiMessage({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <Avatar who="AI" />
      <div className="min-w-0 flex-1 rounded-2xl rounded-tl-[4px] bg-ai-soft px-4 py-3.5">
        <p className="text-overline text-ai-ink">FACILITATOR</p>
        <div className="mt-1 text-body text-ink">{children}</div>
      </div>
    </div>
  );
}
