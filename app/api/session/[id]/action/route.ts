import { z } from "zod";
import { loadSession, json } from "@/lib/session/route";
import { cancel, checkIn, leave, pause, ready, refresh } from "@/lib/session/store";
import { buildView } from "@/lib/session/views";

export const dynamic = "force-dynamic";

// POST /api/session/:id/action. The server decides what is allowed in each
// state (spec §0.6); the client only says what the user tapped.
//   waiting:  cancel (starter) | not_now (partner)
//   check_in: check_in { rating 1–5, cooldown? }
//   active:   pause | leave          paused: ready | leave
const Body = z.discriminatedUnion("type", [
  z.object({ type: z.literal("cancel") }),
  z.object({ type: z.literal("not_now") }),
  z.object({ type: z.literal("check_in"), rating: z.number().int().min(1).max(5), cooldown: z.boolean().optional() }),
  z.object({ type: z.literal("pause") }),
  z.object({ type: z.literal("leave") }),
  z.object({ type: z.literal("ready") }),
]);

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadSession(params);
  if ("res" in r) return r.res;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid" }, 400);

  const { user } = r;
  const session = await refresh(r.session); // act on the current state
  const a = parsed.data;
  const result =
    a.type === "cancel" || a.type === "not_now"
      ? await cancel(session, user._id, a.type)
      : a.type === "check_in"
        ? await checkIn(session, user._id, a.rating, !!a.cooldown)
        : a.type === "pause"
          ? await pause(session, user._id)
          : a.type === "leave"
            ? await leave(session, user._id)
            : await ready(session, user._id);

  if (result.status !== "ok") return json({ error: "not_allowed" }, 409);
  return json(await buildView(result.session, user._id));
}
