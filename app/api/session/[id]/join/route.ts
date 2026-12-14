import { touchPresence } from "@/lib/presence";
import { loadSession, json } from "@/lib/session/route";
import { join } from "@/lib/session/store";
import { buildView } from "@/lib/session/views";

export const dynamic = "force-dynamic";

// POST /api/session/:id/join ("Join now"). Starts the session if both are present.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadSession(params);
  if ("res" in r) return r.res;
  if (r.session.state !== "waiting") return json({ error: "not_waiting" }, 409);
  await touchPresence(r.user._id);
  return json(await buildView(await join(r.session, r.user._id), r.user._id));
}
