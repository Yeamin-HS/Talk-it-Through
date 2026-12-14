import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { SESSION_COOKIE, attemptLogin, sessionCookieOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";

const Body = z.object({
  username: z.string().max(40),
  password: z.string().max(200),
});

// POST /api/auth/login { username, password }
// 200 { ok, needsConsent } | 401 { error: "invalid" } | 429 { error: "locked" }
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
    if (result.status === "locked") return NextResponse.json({ error: "locked" }, { status: 429 });
    if (result.status === "invalid") return NextResponse.json({ error: "invalid" }, { status: 401 });

    const res = NextResponse.json({ ok: true, needsConsent: !result.user.consentedAt });
    res.cookies.set(SESSION_COOKIE, result.token, sessionCookieOptions());
    return res;
  } catch (err) {
    console.error("login failed:", err instanceof Error ? err.message : "unknown");
    return NextResponse.json({ error: "server" }, { status: 500 });
  }
}
