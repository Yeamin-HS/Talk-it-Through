// Presence (spec §3, §7.1, §7.2). A user is "present" if a heartbeat arrived in
// the last 20 s. Two kinds of heartbeat:
//  - app-wide: any signed-in page (Home polls every 5 s) → `presence` collection,
//    used for "online but not joined";
//  - in-session: the session page every 10 s → participants[].lastSeenAt,
//    used for "both present" before a session starts.
// Only presence is ever shown to the partner, never what they are doing.
import type { ObjectId } from "mongodb";
import { getCollection } from "@/lib/db";

export const PRESENT_MS = 20_000;

interface PresenceDoc {
  _id: ObjectId; // userId
  lastSeenAt: Date;
}

export function isPresent(lastSeenAt: Date | undefined, now = Date.now()): boolean {
  return !!lastSeenAt && now - lastSeenAt.getTime() < PRESENT_MS;
}

export async function touchPresence(userId: ObjectId): Promise<void> {
  const col = await getCollection<PresenceDoc>("presence");
  await col.updateOne({ _id: userId }, { $set: { lastSeenAt: new Date() } }, { upsert: true });
}

export async function isOnline(userId: ObjectId): Promise<boolean> {
  const col = await getCollection<PresenceDoc>("presence");
  return isPresent((await col.findOne({ _id: userId }))?.lastSeenAt);
}
