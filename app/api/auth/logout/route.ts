import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, deleteAuthSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

// POST /api/auth/logout: deletes this device's authSession and clears the cookie.
export async function POST(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  try {
    if (token) await deleteAuthSession(token);
  } catch (err) {
    console.error("logout failed:", err instanceof Error ? err.message : "unknown");
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
