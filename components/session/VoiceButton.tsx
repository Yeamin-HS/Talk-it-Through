"use client";

import { useEffect, useRef, useState } from "react";
import { PillButton } from "@/components/ui/PillButton";
import { Note } from "@/components/ui/Note";

// "Hold to speak" (screen 08, DR4, DR8, §8.6). The microphone is on only while the
// button is held (no passive listening). The recording goes once to the server for
// transcription and is never stored; the text lands in the draft for the writer to edit.
const MAX_MS = 60_000;
const MIN_MS = 600;
const MAX_BYTES = 2_000_000;

type Status = "idle" | "recording" | "transcribing";
type Problem = "denied" | "unsupported" | "short" | "break" | "empty" | "failed" | null;

const PROBLEM_TEXT: Record<Exclude<Problem, null>, string> = {
  denied: "The microphone is blocked. Allow it in your browser's settings, or type instead.",
  unsupported: "Voice notes don't work in this browser. You can type instead.",
  short: "Hold the button down while you speak, then let go.",
  break: "The assistant needs a short break. Try again in a minute, or type instead.",
  empty: "I couldn't hear anything. Try again a little closer to the phone.",
  failed: "That didn't work. Please try again, or type instead.",
};

export function VoiceButton({ sessionId, onText, disabled }: { sessionId: string; onText: (t: string) => void; disabled?: boolean }) {
  const [status, setStatus] = useState<Status>("idle");
  const [problem, setProblem] = useState<Problem>(null);
  const [secs, setSecs] = useState(0);
  const rec = useRef<{ recorder: MediaRecorder; stream: MediaStream; chunks: Blob[]; started: number } | null>(null);
  const holding = useRef(false);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);

  // Never leave the microphone on (e.g. when the step changes mid-recording).
  useEffect(() => () => release(true), []); // eslint-disable-line react-hooks/exhaustive-deps

  async function start() {
    if (status !== "idle" || disabled) return;
    holding.current = true;
    setProblem(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return setProblem("unsupported");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      holding.current = false;
      return setProblem("denied");
    }
    if (!holding.current) {
      stream.getTracks().forEach((t) => t.stop()); // let go before the permission prompt finished
      return setProblem("short");
    }
    const recorder = new MediaRecorder(stream);
    const r = { recorder, stream, chunks: [] as Blob[], started: Date.now() };
    recorder.ondataavailable = (e) => e.data.size && r.chunks.push(e.data);
    recorder.onstop = () => send(r);
    rec.current = r;
    recorder.start();
    setStatus("recording");
    setSecs(0);
    tick.current = setInterval(() => {
      const ms = Date.now() - r.started;
      setSecs(Math.floor(ms / 1000));
      if (ms >= MAX_MS) release();
    }, 250);
  }

  /** Stops recording and turns the microphone off. `discard` drops the audio. */
  function release(discard = false) {
    holding.current = false;
    if (tick.current) clearInterval(tick.current);
    const r = rec.current;
    if (!r) return;
    rec.current = null;
    if (discard) r.recorder.onstop = null;
    if (r.recorder.state !== "inactive") r.recorder.stop();
    r.stream.getTracks().forEach((t) => t.stop());
  }

  async function send(r: { recorder: MediaRecorder; chunks: Blob[]; started: number }) {
    const blob = new Blob(r.chunks, { type: r.recorder.mimeType || "audio/webm" });
    r.chunks.length = 0;
    if (Date.now() - r.started < MIN_MS || !blob.size) {
      setStatus("idle");
      return setProblem("short");
    }
    if (blob.size > MAX_BYTES) {
      setStatus("idle");
      return setProblem("failed");
    }
    setStatus("transcribing");
    const res = await fetch(`/api/session/${sessionId}/transcribe`, {
      method: "POST",
      headers: { "Content-Type": blob.type.split(";")[0] },
      body: blob,
    }).catch(() => null);
    setStatus("idle");
    if (res?.ok) {
      const { text } = await res.json();
      if (text?.trim()) onText(text.trim());
      else setProblem("empty");
    } else setProblem(res?.status === 503 ? "break" : "failed");
  }

  const label =
    status === "recording" ? `Listening… 0:${String(secs).padStart(2, "0")} · let go to stop` : status === "transcribing" ? "Writing it down…" : "Hold to speak";

  return (
    <>
      <PillButton
        icon="mic-24-ink"
        aria-label={status === "recording" ? "Recording. Let go to stop." : "Hold to speak"}
        aria-pressed={status === "recording"}
        disabled={disabled || status === "transcribing"}
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId); // a small finger movement doesn't end it
          start();
        }}
        onPointerUp={() => release()}
        onPointerCancel={() => release()}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !e.repeat) {
            e.preventDefault();
            start();
          }
        }}
        onKeyUp={(e) => (e.key === " " || e.key === "Enter") && release()}
        onContextMenu={(e) => e.preventDefault()}
        className={`touch-none select-none ${status === "recording" ? "border-a bg-a-soft text-a-ink" : ""}`}
      >
        {label}
      </PillButton>
      {problem && (
        <div className="basis-full">
          <Note tone="Info" role="status">
            {PROBLEM_TEXT[problem]}
          </Note>
        </div>
      )}
    </>
  );
}
