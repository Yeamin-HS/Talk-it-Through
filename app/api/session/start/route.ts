import { type NextRequest } from "next/server";
import { z } from "zod";
import { getCollection } from "@/lib/db";
import { requireUser, type UserDoc } from "@/lib/auth";
import { touchPresence } from "@/lib/presence";
import { assistantResting } from "@/lib/llm/provider";
import { NOTE_MAX, TOPICS } from "@/lib/session/machine";
import { json } from "@/lib/session/route";
import { startSession } from "@/lib/session/store";

export const dynamic = "force-dynamic";

const Body = z.object({
  topicType: z.enum(TOPICS),
  note: z.string().trim().max(NOTE_MAX).optional().default(""),
});

// POST /api/session/start { topicType, note? }
// 201 { id } | 409 { error: "open_session", id } (one open session per couple, §7.1)
// | 403 { error: "session_limit" } (the couple used all its sessions, §7.1)
// | 503 { error: "resting", until } (both models' daily budgets are spent, §9.3.5)
export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid" }, 400);

  const users = await getCollection<UserDoc>("users");
  const partner = await users.findOne(
    { coupleId: user.coupleId, _id: { $ne: user._id } },
    { projection: { _id: 1, role: 1 } },
  );
  if (!partner) return json({ error: "no_partner" }, 409);

  await touchPresence(user._id);
  const resting = await assistantResting();
  if (resting) return json({ error: "resting", until: resting.toISOString() }, 503);
  const result = await startSession(user, partner, parsed.data.topicType, parsed.data.note);
  if (result.status === "limit") return json({ error: "session_limit" }, 403);
  const id = result.session._id.toHexString();
  return result.status === "ok" ? json({ id }, 201) : json({ error: "open_session", id }, 409);
}
