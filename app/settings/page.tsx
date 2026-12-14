import { requirePageUser, getCoupleCode } from "@/lib/auth";
import { Avatar } from "@/components/ui/Avatar";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { IconLink } from "@/components/ui/IconButton";
import { Note } from "@/components/ui/Note";
import { WebHeader } from "@/components/ui/WebHeader";
import LogoutButton from "./LogoutButton";

export const dynamic = "force-dynamic";

// Settings (Figma M21). For now only the header and the account card with
// Log out; language, tone, About-me, notifications and memory come in M10.
export default async function SettingsPage() {
  const user = await requirePageUser();
  const coupleCode = await getCoupleCode(user.coupleId);
  const name = user.displayLabel ? `${user.displayLabel} · ${user.username}` : user.username;

  return (
    <>
      <WebHeader>
        <Chip tone={user.role}>{name}</Chip>
      </WebHeader>
      <main className="mx-auto flex w-full max-w-[480px] flex-col lg:max-w-[640px] lg:py-6">
        <div className="flex items-center gap-3 px-4 py-2">
          <IconLink href="/home" icon="back-18-ink2" label="Back to home" />
          <h1 className="min-w-0 flex-1 text-heading text-ink">Settings</h1>
        </div>
        <div className="flex flex-col gap-5 p-4">
          <Note tone="Info">Language, tone, About-me and notification settings are coming soon.</Note>
          <Card className="flex flex-col gap-3 p-4">
            <div className="flex items-center gap-3">
              <Avatar who={user.role} label={user.displayLabel ?? user.username} />
              <div className="flex min-w-0 flex-1 flex-col">
                <p className="text-body font-medium text-ink">{name}</p>
                <p className="text-small text-ink-2">Couple {coupleCode} · study account</p>
              </div>
            </div>
            <LogoutButton />
          </Card>
        </div>
      </main>
    </>
  );
}
