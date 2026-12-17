import { z } from "zod";
import { getCollection } from "@/lib/db";
import { requireUser, type UserDoc } from "@/lib/auth";
import { logEvent } from "@/lib/log/events";
import { ABOUT_ME_MAX, type AboutMeDoc } from "@/lib/settings";
import { json } from "@/lib/session/route";

export const dynamic = "force-dynamic";

// PATCH /api/settings: the signed-in user's own settings (screen 21, spec §7.3, DR8,
// DR9, DR10, T4, T5, G17). Only the fields sent change. About-me notes are private:
// stored per user, read only for that user's own summaries, never shown to the partner.
const Body = z
  .object({
    outputLanguage: z.enum(["mixed", "english", "bangla"]),
    tone: z.enum(["friend", "advisor"]),
    notifications: z.enum(["low", "off"]),
    rememberPast: z.boolean(),
    aboutMe: z.string().trim().max(ABOUT_ME_MAX),
  })
  .partial()
  .strict();

export async function PATCH(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !Object.keys(parsed.data).length) return json({ error: "invalid" }, 400);
  const { aboutMe, ...settings } = parsed.data;

  if (Object.keys(settings).length) {
    const set = Object.fromEntries(Object.entries(settings).map(([k, v]) => [`settings.${k}`, v]));
    await (await getCollection<UserDoc>("users")).updateOne({ _id: user._id }, { $set: set });
  }
  if (aboutMe !== undefined) {
    const notes = await getCollection<AboutMeDoc>("aboutMe");
    if (aboutMe) await notes.updateOne({ userId: user._id }, { $set: { notes: aboutMe, updatedAt: new Date() } }, { upsert: true });
    else await notes.deleteOne({ userId: user._id });
  }

  // Research log: which setting changed and to what. Never the About-me text.
  const ctx = { coupleId: user.coupleId, role: user.role };
  for (const [field, value] of Object.entries(settings)) await logEvent("settings_changed", ctx, { field, value });
  if (aboutMe !== undefined) await logEvent("settings_changed", ctx, { field: "aboutMe", value: aboutMe ? "set" : "cleared" });
  return json({ ok: true });
}
