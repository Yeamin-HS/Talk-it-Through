import { z } from "zod";
import { cleanName } from "@/lib/account";
import { changeName, requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/log/events";
import { json } from "@/lib/session/route";

export const dynamic = "force-dynamic";

const Body = z.object({ name: z.string().max(200), password: z.string().max(200) });

// POST /api/auth/name { name, password }: Settings → Change name (spec §6.1.11). Needs the
// current password; wrong tries count towards the login lockout.
// 200 { ok, name } | 400 { error: "invalid" | "name" | "name_taken" | "wrong_password" } | 429 { error: "locked" }
export async function POST(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid" }, 400);
  const name = cleanName(parsed.data.name);
  if (!name) return json({ error: "name" }, 400);

  const result = await changeName(user, name, parsed.data.password);
  if (result === "locked") return json({ error: "locked" }, 429);
  if (result !== "ok") return json({ error: result === "invalid" ? "wrong_password" : result }, 400);
  // Research log: that it changed. Never the name.
  await logEvent("settings_changed", { coupleId: user.coupleId, role: user.role }, { field: "name", value: "changed" });
  return json({ ok: true, name });
}
