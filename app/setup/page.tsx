import { redirect } from "next/navigation";
import { requirePageUser } from "@/lib/auth";
import { Chip } from "@/components/ui/Chip";
import { WebHeader } from "@/components/ui/WebHeader";
import SetupForm from "./SetupForm";

export const dynamic = "force-dynamic";

// First login, before consent (spec §6.1.9): the person picks the name shown in sessions
// and their own password, then logs in again. No Figma screen; laid out like Consent (M02 / W02).
export default async function SetupPage() {
  const user = await requirePageUser({ allowUnconsented: true, allowSetup: true });
  if (!user.mustSetup) redirect("/home");

  return (
    <>
      <WebHeader>
        <Chip tone="Neutral" dot={false}>{user.username}</Chip>
      </WebHeader>
      <main className="flex w-full flex-1 justify-center lg:py-12">
        <div className="flex w-full max-w-[480px] flex-col gap-5 px-4 py-6 lg:p-0">
          <p className="text-overline text-ink-3">FIRST LOGIN · ONE TIME</p>
          <div className="flex flex-col gap-2">
            <h1 className="text-display text-ink">Make this account yours</h1>
            <p className="text-body text-ink-2">Choose your name and your own password. Then you&apos;ll log in again.</p>
            <p lang="bn" className="text-bangla text-ink-3">
              আপনার নাম ও নিজের পাসওয়ার্ড দিন। তারপর আবার লগইন করবেন।
            </p>
          </div>
          <SetupForm username={user.username} />
        </div>
      </main>
    </>
  );
}
