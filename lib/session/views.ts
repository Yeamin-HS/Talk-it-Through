// Per-user session views (spec §7.4, §8.1). /state and the pages send these,
// never raw documents. Fields are picked one by one; nothing is spread.
import type { ObjectId } from "mongodb";
import { getCollection } from "@/lib/db";
import type { Role, UserDoc } from "@/lib/auth";
import { isOnline, isPresent } from "@/lib/presence";
import type { CancelReason, SessionState, TopicType } from "./machine";
import type { SessionDoc } from "./store";

/** What the partner can see of the other's presence: no timestamps, no activity. */
export type PartnerPresence = "offline" | "online" | "here";

export interface SessionView {
  id: string;
  version: number;
  state: SessionState;
  topicType: TopicType;
  createdAt: string;
  cancelReason: CancelReason | null;
  startedByMe: boolean;
  /** The starter's note to the partner (DR7). Written to be read by both. */
  note: string | null;
  me: { label: string; role: Role; joined: boolean };
  partner: { label: string; role: Role; joined: boolean; presence: PartnerPresence };
}

type Labels = Map<string, { label: string; role: Role }>;

async function labelsFor(coupleId: ObjectId): Promise<Labels> {
  const users = await getCollection<UserDoc>("users");
  const list = await users
    .find({ coupleId }, { projection: { username: 1, displayLabel: 1, role: 1 } })
    .toArray();
  return new Map(list.map((u) => [u._id.toHexString(), { label: u.displayLabel ?? u.username, role: u.role }]));
}

export async function buildView(s: SessionDoc, viewerId: ObjectId): Promise<SessionView> {
  const labels = await labelsFor(s.coupleId);
  const mine = s.participants.find((p) => p.userId.equals(viewerId));
  const theirs = s.participants.find((p) => !p.userId.equals(viewerId));
  if (!mine || !theirs) throw new Error("viewer is not a participant");

  const presence: PartnerPresence = isPresent(theirs.lastSeenAt)
    ? "here"
    : (await isOnline(theirs.userId))
      ? "online"
      : "offline";

  const me = labels.get(mine.userId.toHexString());
  const partner = labels.get(theirs.userId.toHexString());
  return {
    id: s._id.toHexString(),
    version: s.version,
    state: s.state,
    topicType: s.topicType,
    createdAt: s.createdAt.toISOString(),
    cancelReason: s.cancelReason ?? null,
    startedByMe: s.startedBy.equals(viewerId),
    note: s.noteToPartner ?? null,
    me: { label: me?.label ?? "", role: mine.role, joined: !!mine.joinedAt },
    partner: { label: partner?.label ?? "", role: theirs.role, joined: !!theirs.joinedAt, presence },
  };
}
