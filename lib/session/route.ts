// Shared guard for /api/session/[id]/* routes: signed in, consented, and the
// session belongs to the user's couple. Anything else is a 404 (spec §6.1.3).
import { NextResponse } from "next/server";
import { findSessionForUser, notFound, requireUser, type UserDoc } from "@/lib/auth";
import type { SessionDoc } from "./store";

export async function loadSession(
  params: Promise<{ id: string }>,
): Promise<{ user: UserDoc; session: SessionDoc } | { res: NextResponse }> {
  const user = await requireUser();
  if (user instanceof NextResponse) return { res: user };
  const { id } = await params;
  const session = (await findSessionForUser(user, id)) as SessionDoc | null;
  if (!session) return { res: notFound() };
  return { user, session };
}

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
