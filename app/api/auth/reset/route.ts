import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { passwordOk } from "@/lib/account";
import { resetPassword } from "@/lib/auth";
import { logEvent } from "@/lib/log/events";

export const dynamic = "force-dynamic";

const Body = z.object({
  username: z.string().max(200),
  givenPassword: z.string().max(200),
  password: z.string().max(200),
});

const STATUS = { invalid: 401, locked: 429, setup: 409 } as const;

// POST /api/auth/reset { username, givenPassword, password }: forgotten password (spec
// §6.1.10). The research team's username and password allow a new password; every device is
// then signed out. "setup" = first login isn't done yet, so the given password still works.
// 200 { ok } | 400 { error: "password" } | 401 { error: "invalid" } | 409 { error: "setup" } | 429 { error: "locked" }
export async function POST(req: NextRequest) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 401 });
  const { username, givenPassword, password } = parsed.data;
  if (!passwordOk(password)) return NextResponse.json({ error: "password" }, { status: 400 });

  try {
    const { status, user } = await resetPassword(username, givenPassword, password);
    // Research log: that it happened. Never what was typed.
    const ctx = user ? { coupleId: user.coupleId, role: user.role } : {};
    if (status !== "ok") {
      await logEvent("password_reset_failed", ctx, { reason: status, knownAccount: !!user });
      return NextResponse.json({ error: status }, { status: STATUS[status] });
    }
    await logEvent("password_reset", ctx);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("password reset failed:", err instanceof Error ? err.message : "unknown");
    return NextResponse.json({ error: "server" }, { status: 500 });
  }
}
