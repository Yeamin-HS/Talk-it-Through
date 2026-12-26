import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { SESSION_COOKIE, attemptLogin, sessionCookieOptions, type UserDoc } from "@/lib/auth";
import { logEvent } from "@/lib/log/events";

/** Research log (§11): couple code and role of a known account; never what was typed. */
async function logFailed(user: UserDoc | null, reason: "locked" | "invalid") {
  await logEvent("login_failed", user ? { coupleId: user.coupleId, role: user.role } : {}, { reason, knownAccount: !!user });
}

export const dynamic = "force-dynamic";

const Body = z.object({
  username: z.string().max(200), // the given username, or the name they chose
  password: z.string().max(200),
});

// POST /api/auth/login { username, password }
// 200 { ok, needsSetup, needsConsent } | 401 { error: "invalid" } | 429 { error: "locked" }
export async function POST(req: NextRequest) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 401 });

  try {
    const result = await attemptLogin(
      parsed.data.username,
      parsed.data.password,
      req.headers.get("user-agent") ?? "",
      req.cookies.get(SESSION_COOKIE)?.value,
    );
    if (result.status !== "ok") {
      await logFailed(result.user, result.status);
      return NextResponse.json({ error: result.status }, { status: result.status === "locked" ? 429 : 401 });
    }
    await logEvent("login", { coupleId: result.user.coupleId, role: result.user.role }, { firstTime: !result.user.consentedAt });

    const res = NextResponse.json({
      ok: true,
      needsSetup: !!result.user.mustSetup,
      needsConsent: !result.user.consentedAt,
    });
    res.cookies.set(SESSION_COOKIE, result.token, sessionCookieOptions());
    return res;
  } catch (err) {
    console.error("login failed:", err instanceof Error ? err.message : "unknown");
    return NextResponse.json({ error: "server" }, { status: 500 });
  }
}
