// Research events (spec §11): never any content. M5 logs the LLM events;
// M11 adds the rest. Logging must never break a request, so errors are swallowed.
import type { ObjectId } from "mongodb";
import { getCollection, getDb } from "../db.ts";

export interface EventCtx {
  sessionId?: ObjectId;
  coupleId?: ObjectId;
  role?: "A" | "B";
}

export interface EventDoc {
  coupleCode: string | null;
  role: "A" | "B" | null;
  sessionId: ObjectId | null;
  event: string;
  from?: string;
  to?: string;
  at: Date;
  meta: Record<string, unknown>;
}

const codes = new Map<string, string>(); // coupleId → "C01" (never changes)

async function coupleCode(coupleId?: ObjectId): Promise<string | null> {
  if (!coupleId) return null;
  const key = coupleId.toHexString();
  if (!codes.has(key)) {
    const c = await (await getDb()).collection("couples").findOne({ _id: coupleId }, { projection: { code: 1 } });
    if (c) codes.set(key, c.code);
  }
  return codes.get(key) ?? null;
}

export async function logEvent(
  event: string,
  ctx: EventCtx = {},
  meta: Record<string, unknown> = {},
  extra: { from?: string; to?: string } = {},
): Promise<void> {
  try {
    const doc: EventDoc = {
      coupleCode: await coupleCode(ctx.coupleId),
      role: ctx.role ?? null,
      sessionId: ctx.sessionId ?? null,
      event,
      ...extra,
      at: new Date(),
      meta,
    };
    await (await getCollection<EventDoc>("events")).insertOne(doc);
  } catch (err) {
    console.error("logEvent failed:", event, err instanceof Error ? err.message : "unknown");
  }
}
