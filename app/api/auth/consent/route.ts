import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUser, type UserDoc } from "@/lib/auth";
import { getCollection } from "@/lib/db";
import { logEvent } from "@/lib/log/events";

export const dynamic = "force-dynamic";

const Body = z.object({ adult: z.literal(true), agree: z.literal(true) });

// POST /api/auth/consent { adult: true, agree: true }: records consentedAt once (spec §6.1.8, §8.10).
export async function POST(req: NextRequest) {
  const user = await requireUser({ allowUnconsented: true });
  if (user instanceof Response) return user;
  if (!Body.safeParse(await req.json().catch(() => null)).success) {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const users = await getCollection<UserDoc>("users");
  const r = await users.updateOne(
    { _id: user._id, consentedAt: { $exists: false } },
    { $set: { consentedAt: new Date() } },
  );
  if (r.modifiedCount) await logEvent("consent_given", { coupleId: user.coupleId, role: user.role });
  return NextResponse.json({ ok: true });
}
