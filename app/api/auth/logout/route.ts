import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, deleteAuthSession, getAuth } from "@/lib/auth";
import { logEvent } from "@/lib/log/events";

export const dynamic = "force-dynamic";

// POST /api/auth/logout: deletes this device's authSession and clears the cookie.
export async function POST(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  try {
    const auth = await getAuth().catch(() => null);
    if (auth?.status === "ok") await logEvent("logout", { coupleId: auth.user.coupleId, role: auth.user.role });
    if (token) await deleteAuthSession(token);
  } catch (err) {
    console.error("logout failed:", err instanceof Error ? err.message : "unknown");
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
