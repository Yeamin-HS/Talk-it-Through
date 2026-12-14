import { getCollection } from "@/lib/db";
import { requireUser, type UserDoc } from "@/lib/auth";
import { isOnline, touchPresence } from "@/lib/presence";
import { json } from "@/lib/session/route";
import { findOpenSession } from "@/lib/session/store";
import { buildView } from "@/lib/session/views";

export const dynamic = "force-dynamic";

// POST /api/presence: app-wide heartbeat from Home (every 5 s). Returns what
// Home needs to stay live: the couple's open session (as this user's view)
// and whether the partner is online. Presence only, never activity.
export async function POST() {
  const user = await requireUser();
  if (user instanceof Response) return user;
  await touchPresence(user._id);

  const open = await findOpenSession(user.coupleId);
  if (open) {
    const session = await buildView(open, user._id);
    return json({ session, partnerOnline: session.partner.presence !== "offline" });
  }
  const users = await getCollection<UserDoc>("users");
  const partner = await users.findOne(
    { coupleId: user.coupleId, _id: { $ne: user._id } },
    { projection: { _id: 1 } },
  );
  return json({ session: null, partnerOnline: partner ? await isOnline(partner._id) : false });
}
