import { kickAi } from "@/lib/session/ai";
import { loadSession, json } from "@/lib/session/route";
import { refresh } from "@/lib/session/store";
import { buildView } from "@/lib/session/views";

export const dynamic = "force-dynamic";

// GET /api/session/:id/state[?since=<version>] -> this user's view (polled every 2 s).
// If nothing changed since <version>, a tiny reply with only the live presence
// fields (presence changes don't bump the version).
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadSession(params);
  if ("res" in r) return r.res;
  const session = await refresh(r.session);
  kickAi(session); // resumes AI work after a break or a restart (§9.3)
  const since = Number(new URL(req.url).searchParams.get("since"));
  const unchanged = Number.isInteger(since) && since === session.version;
  const view = await buildView(session, r.user._id, { content: !unchanged });
  if (unchanged) {
    return json({ unchanged: true, version: view.version, presence: view.partner.presence, away: view.partner.away });
  }
  return json(view);
}
