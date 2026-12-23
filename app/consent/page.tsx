import { redirect } from "next/navigation";
import { requirePageUser } from "@/lib/auth";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { IconWell, type IconName } from "@/components/ui/Icon";
import { WebHeader } from "@/components/ui/WebHeader";
import ConsentForm from "./ConsentForm";

export const dynamic = "force-dynamic";

// First-login consent and privacy promise, shown once per account
// (spec §6.1.8, §8.9, §8.10; Figma M02 mobile / W02 web).
type Promise_ = {
  icon: IconName;
  well: "bg-a-soft" | "bg-surface-2" | "bg-ai-soft" | "bg-help-soft";
  title: string;
  body: string;
};

const PROMISES: Promise_[] = [
  { icon: "heart-20-a-ink", well: "bg-a-soft", title: "It helps you understand each other", body: "It never decides who is right." },
  { icon: "eyeoff-20-ink2", well: "bg-surface-2", title: "What you write stays private", body: "Your partner only sees summaries you both confirm." },
  { icon: "trash-20-ink2", well: "bg-surface-2", title: "Nothing is saved by default", body: "Saving needs both of you. Either of you can delete for yourself." },
  {
    icon: "sparkle-20-ai-ink",
    well: "bg-ai-soft",
    title: "A third-party AI reads your messages",
    body: "Messages are processed by an external AI service (OpenRouter). Please don't type full names, workplaces or other identifying details.",
  },
  { icon: "shield-20-help-ink", well: "bg-help-soft", title: "Help if something feels unsafe", body: "If you write about harm, we pause and show help only to you." },
];

export default async function ConsentPage() {
  const user = await requirePageUser({ allowUnconsented: true });
  if (user.consentedAt) redirect("/home");

  return (
    <>
      <WebHeader>
        <Chip tone="Neutral" dot={false}>{user.username}</Chip>
      </WebHeader>
      <main className="flex w-full flex-1 justify-center lg:py-12">
        <div className="flex w-full max-w-[480px] flex-col gap-5 px-4 py-6 lg:max-w-[640px] lg:p-0">
          <p className="text-overline text-ink-3">BEFORE YOU START · ONE TIME</p>
          <h1 className="text-display text-ink">Our promise to you both</h1>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-border">
              {PROMISES.map((p) => (
                <li key={p.title} className="flex items-start gap-3.5 px-4 py-3.5">
                  <IconWell name={p.icon} size={40} bg={p.well} />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <p className="text-body font-medium text-ink">{p.title}</p>
                    <p className="text-small text-ink-2">{p.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          <ConsentForm />
        </div>
      </main>
    </>
  );
}
