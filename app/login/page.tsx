import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { IconWell, type IconName } from "@/components/ui/Icon";
import { Logo } from "@/components/ui/Logo";
import { WebHeader } from "@/components/ui/WebHeader";
import LoginForm from "./LoginForm";

export const dynamic = "force-dynamic";

// Login (spec §6.2; Figma M01 mobile / W01 web). No sign-up anywhere: accounts come from the seed script.
const PROMISES: [IconName, string][] = [
  ["eyeoff-18-a-ink", "Your words stay private to you"],
  ["check-18-a-ink", "Nothing moves on until you both confirm"],
  ["heart-18-a-ink", "Options, never verdicts"],
];

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const auth = await getAuth();
  if (auth.status === "ok") redirect(auth.user.consentedAt ? "/home" : "/consent");
  const { reason } = await searchParams;

  return (
    <>
      <WebHeader />
      <main className="mx-auto flex w-full max-w-[1280px] flex-1 justify-center lg:items-start lg:justify-start lg:gap-14 lg:px-10 lg:py-16 xl:px-20">
        {/* Web only: intro panel (W01) */}
        <section className="hidden max-w-[560px] flex-1 flex-col gap-5 rounded-3xl bg-a-soft p-12 lg:flex">
          <p className="text-overline text-a-ink">A JOINT-SESSION AI FOR COUPLES</p>
          <h2 className="text-display text-ink">Talk it through, together.</h2>
          <p className="text-body text-ink-2">
            Each of you shares your side privately. You both check the summary. Only then does the
            AI help — and it never decides who is right.
          </p>
          {PROMISES.map(([icon, text]) => (
            <p key={text} className="flex items-center gap-3 text-body font-medium text-a-ink">
              <IconWell name={icon} size={36} bg="bg-surface" />
              {text}
            </p>
          ))}
        </section>

        {/* Mobile: the whole screen (M01). Web: the login card (W01). */}
        <section className="flex w-full max-w-[480px] flex-col gap-7 px-4 py-10 lg:shrink-0 lg:gap-6 lg:rounded-3xl lg:border lg:border-border lg:bg-surface lg:p-8">
          <div className="lg:hidden">
            <Logo />
          </div>
          <div className="flex flex-col gap-2">
            <h1 className="text-display text-ink">Welcome</h1>
            <p className="text-body text-ink-2">
              Log in with the username and password your research team gave you. Please use your
              own phone.
            </p>
            <p lang="bn" className="text-bangla text-ink-3">
              রিসার্চ টিমের দেওয়া লগইন ব্যবহার করুন। নিজের ফোন ব্যবহার করুন।
            </p>
          </div>
          <LoginForm replaced={reason === "replaced"} />
        </section>
      </main>
    </>
  );
}
