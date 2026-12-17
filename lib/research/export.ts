// Research export (spec §11, §8.5). Reads ONLY `events` and `surveys`, never a content
// collection, so the team can analyse the study without access to anyone's words.
// Rows are keyed by couple code and role. Server-only.
import { getCollection } from "@/lib/db";
import type { EventDoc } from "@/lib/log/events";
import type { SurveyDoc } from "@/lib/session/store";

export const EXPORT_TABLES = ["events", "surveys"] as const;
export type ExportTable = (typeof EXPORT_TABLES)[number];

/** One CSV cell. Quotes when needed; a leading = + - @ gets a ' so a spreadsheet never
 *  runs it as a formula (the survey comment is free text). */
function cell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}
const row = (values: unknown[]) => values.map(cell).join(",");

export interface ExportFilter {
  couple?: string; // e.g. "C01"
  since?: Date;
}

export async function exportCsv(table: ExportTable, f: ExportFilter = {}): Promise<{ csv: string; rows: number }> {
  const query = { ...(f.couple && { coupleCode: f.couple }), ...(f.since && { at: { $gte: f.since } }) };
  const lines: string[] = [];
  if (table === "events") {
    lines.push(row(["at", "coupleCode", "role", "sessionId", "event", "from", "to", "meta"]));
    const cursor = (await getCollection<EventDoc>("events")).find(query).sort({ at: 1 });
    for await (const e of cursor) {
      lines.push(row([e.at, e.coupleCode, e.role, e.sessionId?.toHexString(), e.event, e.from, e.to, e.meta ?? {}]));
    }
  } else {
    lines.push(row(["at", "coupleCode", "role", "sessionId", "skipped", "accurate", "fair", "understood", "easy", "reliable", "comment"]));
    const cursor = (await getCollection<SurveyDoc>("surveys")).find(query).sort({ at: 1 });
    for await (const x of cursor) {
      const a = x.answers;
      lines.push(row([x.at, x.coupleCode, x.role, x.sessionId.toHexString(), x.skipped, a?.accurate, a?.fair, a?.understood, a?.easy, a?.reliable, x.comment]));
    }
  }
  return { csv: `﻿${lines.join("\r\n")}\r\n`, rows: lines.length - 1 }; // BOM: Excel reads Bangla correctly
}
