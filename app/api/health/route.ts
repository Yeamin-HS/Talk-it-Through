import { NextResponse } from "next/server";
import { pingDb } from "@/lib/db";

export const dynamic = "force-dynamic";

// GET /api/health -> { db: "ok" } or 503 { db: "error" }. Never returns error details.
export async function GET() {
  const ok = await pingDb();
  return NextResponse.json(
    { db: ok ? "ok" : "error" },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
