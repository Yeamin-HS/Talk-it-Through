import { NextResponse } from "next/server";
import { requireUser, toMe } from "@/lib/auth";

export const dynamic = "force-dynamic";

// GET /api/auth/me -> own profile, or 401 { error: "signed_out" | "replaced" }
export async function GET() {
  const user = await requireUser({ allowUnconsented: true, allowSetup: true });
  if (user instanceof Response) return user;
  return NextResponse.json(await toMe(user), { headers: { "Cache-Control": "no-store" } });
}
