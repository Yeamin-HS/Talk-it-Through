// User settings that live outside the users document (spec §7.4 aboutMe) and the
// couple-level rule for "Remember past sessions" (T5, G17). Server-only.
import type { ObjectId } from "mongodb";
import { getCollection } from "@/lib/db";
import type { UserDoc } from "@/lib/auth";

export const ABOUT_ME_MAX = 500;

/** Private About-me notes (T4): shape the tone of this user's own summaries; never
 *  quoted, never shown to the partner. */
export interface AboutMeDoc {
  userId: ObjectId;
  notes: string;
  updatedAt: Date;
}

export async function readAboutMe(userId: ObjectId): Promise<string> {
  return (await (await getCollection<AboutMeDoc>("aboutMe")).findOne({ userId }))?.notes ?? "";
}

/** "Remember past sessions" is off by default, and memory is used only when BOTH partners
 *  turned it on (screen 21). Turning it off keeps saves; they are just not used. */
export async function bothRememberPast(coupleId: ObjectId): Promise<boolean> {
  const users = await (await getCollection<UserDoc>("users"))
    .find({ coupleId }, { projection: { "settings.rememberPast": 1 } })
    .toArray();
  return users.length === 2 && users.every((u) => u.settings?.rememberPast === true);
}
