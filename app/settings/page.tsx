import { requirePageUser, getCoupleCode, getPartner } from "@/lib/auth";
import { MaskIcon } from "@/components/ui/Icon";
import { ABOUT_ME_MAX, readAboutMe } from "@/lib/settings";
import { SettingsForm } from "./SettingsForm";
import { Avatar } from "@/components/ui/Avatar";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { IconLink } from "@/components/ui/IconButton";
import { WebHeader } from "@/components/ui/WebHeader";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import LogoutButton from "./LogoutButton";
import NameForm from "./NameForm";

export const dynamic = "force-dynamic";

// Settings (screen 21; spec DR8, DR9, DR10, T4, T5, G17): output language, tone (with a
// preview), private About-me notes, notifications, "Remember past sessions", and the
// account card with Change name (§6.1.11) and Log out. Each partner's settings are their own.
export default async function SettingsPage() {
  const user = await requirePageUser();
  const [coupleCode, partner, aboutMe] = await Promise.all([getCoupleCode(user.coupleId), getPartner(user), readAboutMe(user._id)]);
  const name = user.displayLabel ? `${user.displayLabel} · ${user.username}` : user.username;

  return (
    <>
      <WebHeader nav>
        <Chip tone={user.role}>{name}</Chip>
        <IconLink href="/home" label="Close settings">
          <MaskIcon name="x-24-ink" size={20} className="text-ink-2" />
        </IconLink>
      </WebHeader>
      <main className="mx-auto flex w-full max-w-[480px] flex-col lg:max-w-[600px] lg:py-10">
        <div className="flex items-center gap-3 px-4 pt-4 pb-2 lg:hidden">
          <IconLink href="/home" icon="back-18-ink2" label="Back to home" />
          <h1 className="min-w-0 flex-1 text-heading text-ink">Settings</h1>
          <ThemeToggle />
        </div>
        <h1 className="hidden text-display text-ink lg:mb-6 lg:block">Settings</h1>
        <div className="flex flex-col gap-6 p-4 lg:p-0">
          <SettingsForm
            initial={{
              outputLanguage: user.settings?.outputLanguage ?? "mixed",
              tone: user.settings?.tone ?? "friend",
              notifications: user.settings?.notifications ?? "low",
              rememberPast: user.settings?.rememberPast === true,
              aboutMe,
            }}
            partnerLabel={partner?.label ?? "your partner"}
            max={ABOUT_ME_MAX}
          />
          <Card className="flex flex-col gap-3 p-4">
            <div className="flex items-center gap-3">
              <Avatar who={user.role} label={user.displayLabel ?? user.username} />
              <div className="flex min-w-0 flex-1 flex-col">
                <p className="text-body font-medium text-ink">{name}</p>
                <p className="text-small text-ink-2">Couple {coupleCode} · study account</p>
              </div>
            </div>
            <NameForm current={user.displayLabel ?? null} username={user.username} />
            <LogoutButton />
          </Card>
        </div>
      </main>
    </>
  );
}
