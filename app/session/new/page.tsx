import { redirect } from "next/navigation";
import { getPartner, requirePageUser } from "@/lib/auth";
import { Chip } from "@/components/ui/Chip";
import { IconLink } from "@/components/ui/IconButton";
import { WebHeader } from "@/components/ui/WebHeader";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { MaskIcon } from "@/components/ui/Icon";
import { TOPICS, type TopicType } from "@/lib/session/machine";
import { findOpenSession, sessionLimitReached } from "@/lib/session/store";
import NewSessionForm from "./NewSessionForm";

export const dynamic = "force-dynamic";

// Start a session + note to the partner (spec §7.1, DR7; Figma M04 / W04).
export default async function NewSessionPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requirePageUser();
  // Only one open session per couple: go to it instead (§7.1).
  const open = await findOpenSession(user.coupleId);
  if (open) redirect(`/session/${open._id.toHexString()}`);

  const partner = await getPartner(user);
  if (!partner) redirect("/home");
  const limited = await sessionLimitReached(user.coupleId);
  const { topic } = await searchParams;
  const initial = (TOPICS as readonly string[]).includes(String(topic)) ? (topic as TopicType) : "disagreement";
  const name = user.displayLabel ?? user.username;

  return (
    <>
      <WebHeader nav>
        <Chip tone={user.role}>{name}</Chip>
        <IconLink href="/home" label="Close">
          <MaskIcon name="x-24-ink" size={18} className="text-ink" />
        </IconLink>
      </WebHeader>
      <main className="mx-auto flex w-full max-w-[480px] flex-col lg:max-w-[640px] lg:py-10">
        <div className="flex items-center gap-3 px-4 py-2 lg:hidden">
          <IconLink href="/home" icon="back-18-ink2" label="Back to home" />
          <h1 className="min-w-0 flex-1 text-heading text-ink">New session</h1>
          <ThemeToggle />
        </div>
        <NewSessionForm partnerLabel={partner.label} initialTopic={initial} limitReached={limited} />
      </main>
    </>
  );
}
