import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { IconWell, type IconName } from "@/components/ui/Icon";
import { COPY, LANG_COOKIE, toLang } from "./copy";
import { CoupleDoodle } from "./CoupleDoodle";
import { FrontHeader, FrontIllustrations, HeroBanner, HowItWorks, InfoLink } from "./FrontParts";
import LoginForm from "./LoginForm";

export const dynamic = "force-dynamic";

// Login and front page (spec §6.2; Figma M01 / W01, extended to the team's front-page mockup:
// banner, How a session works, illustrations, footer, EN / বাংলা). No sign-up anywhere:
// accounts come from the seed script. Web: intro card left, login card right. Mobile: banner,
// then the login card, then the intro, so logging in comes first.
const PROMISE_ICONS: IconName[] = ["eyeoff-18-a-ink", "check-18-a-ink", "heart-18-a-ink"];

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const auth = await getAuth();
  if (auth.status === "ok") redirect(auth.user.mustSetup ? "/setup" : auth.user.consentedAt ? "/home" : "/consent");
  const { reason } = await searchParams;
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  const t = COPY[lang];

  return (
    <div lang={lang} className="flex flex-1 flex-col">
      <FrontHeader t={t} lang={lang} />
      <main className="mx-auto flex w-full max-w-[1212px] flex-1 flex-col gap-10 px-4 pt-2 pb-4 lg:gap-12 lg:px-10 lg:pt-10">
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-[auto_1fr] lg:gap-x-8 lg:gap-y-0">
          {/* Web: the soft teal card behind the banner and the intro */}
          <div aria-hidden className="hidden rounded-3xl bg-a-soft lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:block" />

          <div className="lg:col-start-1 lg:row-start-1 lg:px-7 lg:pt-7">
            <HeroBanner t={t} />
          </div>

          <section
            aria-labelledby="welcome"
            className="flex flex-col gap-5 rounded-3xl border border-border bg-surface p-5 shadow-[0_16px_40px_-28px_rgb(0_0_0/0.35)] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:gap-6 lg:self-start lg:p-8"
          >
            <div className="flex flex-col gap-2">
              <h1 id="welcome" className="text-title text-ink lg:text-heading">
                {t.login.welcome}
              </h1>
              <p className="text-body text-ink-2">{t.login.body}</p>
              <p lang={t.login.otherLang} className="text-bangla text-ink-3">
                {t.login.other}
              </p>
            </div>
            <LoginForm notice={reason === "replaced" || reason === "ready" ? reason : null} t={t.login} lang={lang} />
          </section>

          <section className="flex flex-col gap-3 rounded-3xl bg-a-soft p-5 lg:col-start-1 lg:row-start-2 lg:rounded-none lg:bg-transparent lg:px-7 lg:pt-6 lg:pb-9">
            <p className="text-label tracking-wide text-a-ink lg:text-body lg:font-semibold">{t.intro.overline}</p>
            <h2 className="text-body font-semibold text-ink">{t.intro.heading}</h2>
            <p className="max-w-[560px] text-body text-ink-2">{t.intro.body}</p>
            <ul className="mt-2 flex flex-col gap-3">
              {t.intro.promises.map((text, i) => (
                <li key={text} className="flex items-center gap-3 text-body font-medium text-a-ink">
                  <IconWell name={PROMISE_ICONS[i]} size={36} bg="bg-surface" />
                  {text}
                </li>
              ))}
            </ul>
            <CoupleDoodle className="mx-auto mt-3 w-full max-w-[300px] lg:mt-auto lg:max-w-[360px]" />
          </section>
        </div>

        <HowItWorks t={t} />
        <FrontIllustrations />
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-[1212px] flex-col gap-3 px-4 py-5 text-small text-ink-2 lg:flex-row lg:items-center lg:justify-between lg:px-10">
          <p>{t.footer.note}</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {/* Mobile has no header nav, so Privacy and Help live here. */}
            <InfoLink kind="privacy" t={t} lang={lang} className="inline-flex min-h-11 items-center text-label text-ink underline underline-offset-4 lg:hidden" />
            <InfoLink kind="help" t={t} lang={lang} className="inline-flex min-h-11 items-center text-label text-ink underline underline-offset-4 lg:hidden" />
            <p>{t.footer.trouble}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
