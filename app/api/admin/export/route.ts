import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { logEvent } from "@/lib/log/events";
import { EXPORT_TABLES, exportCsv, type ExportTable } from "@/lib/research/export";

export const dynamic = "force-dynamic";

// GET /api/admin/export?token=…&table=events|surveys[&couple=C01][&since=2026-12-20]
// (or the token as "Authorization: Bearer …"). The research team's CSV export (spec §11).
// It reads only events and surveys, never content (§8.5). Without a valid token, the same
// 404 as a page that doesn't exist. Disabled while ADMIN_EXPORT_TOKEN is unset or short.
const MIN_TOKEN = 16; // use a long random value (e.g. openssl rand -base64 32)

function expectedToken(): string {
  return (process.env.ADMIN_EXPORT_TOKEN ?? "").split("#")[0].trim();
}

function sameToken(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

const notFound = () => NextResponse.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(req: NextRequest) {
  const expected = expectedToken();
  const url = req.nextUrl;
  const given = url.searchParams.get("token") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (expected.length < MIN_TOKEN || !given || !sameToken(given, expected)) return notFound();

  const table = (url.searchParams.get("table") ?? "events") as ExportTable;
  if (!EXPORT_TABLES.includes(table)) return NextResponse.json({ error: "table must be events or surveys" }, { status: 400 });
  const couple = url.searchParams.get("couple")?.toUpperCase() || undefined;
  if (couple && !/^C\d{2,3}$/.test(couple)) return NextResponse.json({ error: "couple must look like C01" }, { status: 400 });
  const sinceRaw = url.searchParams.get("since");
  const since = sinceRaw ? new Date(sinceRaw) : undefined;
  if (since && Number.isNaN(since.getTime())) return NextResponse.json({ error: "since must be a date" }, { status: 400 });

  const { csv, rows } = await exportCsv(table, { couple, since });
  await logEvent("admin_export", {}, { table, rows, couple: couple ?? null });
  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="talkitthrough-${table}${couple ? `-${couple}` : ""}-${day}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
