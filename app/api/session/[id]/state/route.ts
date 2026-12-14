import { loadSession, json } from "@/lib/session/route";
import { refresh } from "@/lib/session/store";
import { buildView } from "@/lib/session/views";

export const dynamic = "force-dynamic";

// GET /api/session/:id/state -> this user's view (polled every 2 s).
// M4 adds ?since=<version> to skip unchanged responses.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadSession(params);
  if ("res" in r) return r.res;
  return json(await buildView(await refresh(r.session), r.user._id));
}
