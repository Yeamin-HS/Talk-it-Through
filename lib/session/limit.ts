// Total sessions per couple (spec §7.1). No "@/" imports, so scripts can load it with plain Node.
import type { ObjectId } from "mongodb";

export const MAX_SESSIONS = 12; // couples.sessionLimit overrides it for one couple

/** Sessions that count: both partners joined (startedAt), since the couple's last reset.
 *  Invites that were cancelled or timed out don't count. */
export function countedSessions(coupleId: ObjectId, from?: Date) {
  return { coupleId, startedAt: from ? { $gte: from } : { $exists: true } };
}
