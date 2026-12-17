import { MaskIcon, type IconName } from "@/components/ui/Icon";

// The help directory (spec §8.8, screen 19), in English and Bangla. Used on the
// safety stop screen (writer only) and in the in-session Help sheet.
// D5 (spec §13): every number and contact must be verified by the team before the study.
const CONTACTS: { icon: IconName; name: string; bn: string; detail: string; action?: { label: string; href: string } }[] = [
  {
    icon: "phone-24-ink",
    name: "National emergency",
    bn: "জাতীয় জরুরি সেবা",
    detail: "Police, fire, ambulance",
    action: { label: "Call 999", href: "tel:999" },
  },
  {
    icon: "phone-24-ink",
    name: "Women & children violence helpline",
    bn: "নারী ও শিশু নির্যাতন প্রতিরোধ হেল্পলাইন",
    detail: "Free, 24 hours",
    action: { label: "Call 109", href: "tel:109" },
  },
  {
    icon: "heart-24-ink",
    name: "Emotional support",
    bn: "মানসিক সহায়তা: কান পেতে রই",
    detail: "Kaan Pete Roi listening service",
    action: { label: "See contact", href: "https://kaanpeteroi.org" },
  },
  {
    icon: "user-24-ink",
    name: "Someone you trust",
    bn: "বিশ্বস্ত কেউ",
    detail: "A counsellor, friend or family member",
  },
];

export function HelpDirectory() {
  return (
    <ul className="flex w-full flex-col divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface text-left">
      {CONTACTS.map((c) => (
        <li key={c.name} className="flex items-center gap-3 px-4 py-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-help-soft text-help-ink" aria-hidden>
            <MaskIcon name={c.icon} size={20} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="text-body font-medium text-ink">{c.name}</p>
            <p className="text-small text-ink-2">{c.detail}</p>
            <p lang="bn" className="text-small text-ink-3">{c.bn}</p>
          </div>
          {c.action && (
            <a
              href={c.action.href}
              {...(c.action.href.startsWith("http") && { target: "_blank", rel: "noopener noreferrer" })}
              className="inline-flex h-10 shrink-0 items-center rounded-full bg-action px-4 text-body font-semibold whitespace-nowrap text-action-ink"
            >
              {c.action.label}
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
