import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { SESSION_COOKIE, attemptLogin, sessionCookieOptions, type UserDoc } from "@/lib/auth";
import { getCollection } from "@/lib/db";
import { logEvent } from "@/lib/log/events";

/** Research log (§11): couple code and role of a known account; never the username or password. */
async function logLogin(event: "login" | "login_failed", username: string, meta: Record<string, unknown> = {}) {
  const u = await (await getCollection<UserDoc>("users")).findOne(
    { username: username.trim().toLowerCase() },
    { projection: { coupleId: 1, role: 1 } },
  );
  await logEvent(event, u ? { coupleId: u.coupleId, role: u.role } : {}, { ...meta, knownAccount: !!u });
}

export const dynamic = "force-dynamic";

const Body = z.object({
  username: z.string().max(40),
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
    if (result.status === "locked") {
      await logLogin("login_failed", parsed.data.username, { reason: "locked" });
      return NextResponse.json({ error: "locked" }, { status: 429 });
    }
    if (result.status === "invalid") {
      await logLogin("login_failed", parsed.data.username, { reason: "invalid" });
      return NextResponse.json({ error: "invalid" }, { status: 401 });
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
