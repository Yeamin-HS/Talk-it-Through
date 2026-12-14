import { touchPresence } from "@/lib/presence";
import { loadSession, json } from "@/lib/session/route";
import { heartbeat } from "@/lib/session/store";

export const dynamic = "force-dynamic";

// POST /api/session/:id/heartbeat (every 10 s while the session page is open, §7.2)
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadSession(params);
  if ("res" in r) return r.res;
  await touchPresence(r.user._id);
  const s = await heartbeat(r.session, r.user._id);
  return json({ ok: true, version: s.version });
}
