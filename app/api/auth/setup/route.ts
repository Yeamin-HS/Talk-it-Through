import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { cleanName, passwordOk } from "@/lib/account";
import { SESSION_COOKIE, finishSetup, getPartner, requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/log/events";

export const dynamic = "force-dynamic";

const Body = z.object({ name: z.string().max(200), password: z.string().max(200) });

// POST /api/auth/setup { name, password }: first login only (spec §6.1.9). Saves the name
// and the new password's hash on the given account, then signs it out everywhere, so the
// person logs in again with the same username and the new password.
// 200 { ok } | 400 { error: "invalid" | "name" | "password" | "same_name" } | 409 { error: "done" }
export async function POST(req: NextRequest) {
  const user = await requireUser({ allowUnconsented: true, allowSetup: true });
  if (user instanceof Response) return user;
  if (!user.mustSetup) return NextResponse.json({ error: "done" }, { status: 409 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const name = cleanName(parsed.data.name);
  if (!name) return NextResponse.json({ error: "name" }, { status: 400 });
  if (!passwordOk(parsed.data.password)) return NextResponse.json({ error: "password" }, { status: 400 });
  // Two identical names would leave the couple, and the AI, unable to tell who is who.
  const partner = await getPartner(user);
  if (partner?.label.toLowerCase() === name.toLowerCase()) {
    return NextResponse.json({ error: "same_name" }, { status: 400 });
  }

  if (!(await finishSetup(user, name, parsed.data.password))) {
    return NextResponse.json({ error: "done" }, { status: 409 });
  }
  // Research log: that it happened. Never the name or the password.
  await logEvent("account_setup", { coupleId: user.coupleId, role: user.role });
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
