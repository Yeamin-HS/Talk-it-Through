import { z } from "zod";
import { loadSession, json } from "@/lib/session/route";
import { cancel } from "@/lib/session/store";
import { buildView } from "@/lib/session/views";

export const dynamic = "force-dynamic";

// M3 actions: "cancel" (starter) and "not_now" (partner), only while waiting.
// M4 adds the in-session actions (pause, leave, resume, check-in…).
const Body = z.object({ type: z.enum(["cancel", "not_now"]) });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadSession(params);
  if ("res" in r) return r.res;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid" }, 400);

  const result = await cancel(r.session, r.user._id, parsed.data.type);
  if (result.status !== "ok") return json({ error: "not_allowed" }, 409);
  return json(await buildView(result.session, r.user._id));
}
