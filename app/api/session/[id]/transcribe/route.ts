import { LlmUnavailable, callLLM } from "@/lib/llm/provider";
import { logEvent } from "@/lib/log/events";
import { loadSession, json } from "@/lib/session/route";
import { refresh } from "@/lib/session/store";

export const dynamic = "force-dynamic";

// POST /api/session/:id/transcribe  (body: the raw recording, Content-Type audio/*)
// "Hold to speak" (screen 08, DR4, DR8). Only for my own draft while I'm still writing it.
// §8.6: the audio exists only for this request. It is sent once to the transcription
// model and never stored or logged. The text goes back to my draft only, unstored.
// 200 { text } | 409 not now | 413 too long | 415 not audio | 503 the assistant needs a short break.
const MAX_BYTES = 2_000_000; // about a minute of compressed speech

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadSession(params);
  if ("res" in r) return r.res;
  const { user } = r;
  const s = await refresh(r.session);
  const me = s.participants.find((p) => p.userId.equals(user._id));
  if (s.state !== "telling" || !me || me.submittedAt) return json({ error: "not_allowed" }, 409);

  const mimeType = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!/^audio\/[a-z0-9.+-]+$/.test(mimeType)) return json({ error: "not_audio" }, 415);
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) return json({ error: "too_long" }, 413);
  const bytes = Buffer.from(await req.arrayBuffer());
  if (bytes.length > MAX_BYTES) return json({ error: "too_long" }, 413);
  if (!bytes.length) return json({ error: "empty" }, 400);

  try {
    const out = await callLLM(
      "transcribe",
      { audio: bytes.toString("base64"), mimeType },
      { sessionId: s._id, coupleId: s.coupleId, role: user.role },
    );
    await logEvent("voice_transcribed", { sessionId: s._id, coupleId: s.coupleId, role: user.role }, { bytes: bytes.length, empty: !out.text });
    return json({ text: out.text });
  } catch (err) {
    if (err instanceof LlmUnavailable) return json({ error: "assistant_break" }, 503);
    throw err;
  } finally {
    bytes.fill(0); // drop the audio
  }
}
