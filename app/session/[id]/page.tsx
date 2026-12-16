import { notFound } from "next/navigation";
import { findSessionForUser, requirePageUser } from "@/lib/auth";
import { refresh, type SessionDoc } from "@/lib/session/store";
import { buildView } from "@/lib/session/views";
import SessionRoom from "./SessionRoom";

export const dynamic = "force-dynamic";

// The live room (spec §5.3, §7). Renders by state. Another couple's session
// id gives the same 404 as one that doesn't exist (§6.1.3).
export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser();
  const { id } = await params;
  const session = (await findSessionForUser(user, id)) as SessionDoc | null;
  if (!session) notFound();
  const view = await buildView(await refresh(session), user._id);
  const name = user.displayLabel ? `${user.displayLabel} · ${user.username}` : user.username;

  return <SessionRoom initial={view} userChip={{ tone: user.role, label: name }} />;
}
