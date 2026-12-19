"use client";

import { useEffect, useRef, useState } from "react";
import { PillButton } from "@/components/ui/PillButton";
import { Note } from "@/components/ui/Note";

// "Tap to speak" (screen 08, DR4, DR8, §8.6). One tap turns the microphone on, a second
// tap turns it off (holding the button down was hard on a phone). No passive listening:
// the mic is on only between the two taps, the button shows it clearly while it is, and
// it stops by itself after a minute, when the page is hidden, or when the step changes.
// The recording goes once to the server for transcription and is never stored; the
// text lands in the draft for the writer to edit.
const MAX_MS = 60_000;
const MIN_MS = 600;
const MAX_BYTES = 2_000_000;

type Status = "idle" | "starting" | "recording" | "transcribing";
type Problem = "denied" | "unsupported" | "short" | "break" | "empty" | "failed" | null;

const PROBLEM_TEXT: Record<Exclude<Problem, null>, string> = {
  denied: "The microphone is blocked. Allow it in your browser's settings, or type instead.",
  unsupported: "Voice notes don't work in this browser. You can type instead.",
  short: "That was too short. Tap once, speak, then tap again to stop.",
  break: "The assistant needs a short break. Try again in a minute, or type instead.",
  empty: "I couldn't hear anything. Try again a little closer to the phone.",
  failed: "That didn't work. Please try again, or type instead.",
};

export function VoiceButton({ sessionId, onText, disabled }: { sessionId: string; onText: (t: string) => void; disabled?: boolean }) {
  const [status, setStatus] = useState<Status>("idle");
  const [problem, setProblem] = useState<Problem>(null);
  const [secs, setSecs] = useState(0);
  const rec = useRef<{ recorder: MediaRecorder; stream: MediaStream; chunks: Blob[]; started: number } | null>(null);
  const cancelled = useRef(false); // tapped again (or left) before the mic was ready
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);

  // Never leave the microphone on: not when the step changes mid-recording (discard),
  // and not when the phone locks or the tab is hidden (stop and keep what was said).
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && release();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      release(true);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function toggle() {
    if (status === "idle") start();
    else if (status === "starting") {
      cancelled.current = true; // the permission prompt may still be open
      setStatus("idle");
    } else if (status === "recording") release();
  }

  async function start() {
    if (disabled) return;
    setProblem(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return setProblem("unsupported");
    cancelled.current = false;
    setStatus("starting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setStatus("idle");
      return setProblem("denied");
    }
    if (cancelled.current) {
      stream.getTracks().forEach((t) => t.stop()); // tapped off (or hidden) before the mic was ready
      return setStatus("idle");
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
    cancelled.current = true;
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

  const recording = status === "recording";
  const label = recording
    ? `Listening… 0:${String(secs).padStart(2, "0")} · tap to stop`
    : status === "starting"
      ? "Turning the mic on…"
      : status === "transcribing"
        ? "Writing it down…"
        : "Tap to speak";

  return (
    <>
      <PillButton
        icon={recording ? undefined : "mic-24-ink"}
        loading={status === "transcribing"}
        aria-label={recording ? `Recording, ${secs} seconds. Tap to stop.` : status === "starting" ? "Turning the microphone on. Tap to cancel." : status === "transcribing" ? "Writing down what you said" : "Tap to speak"}
        aria-pressed={recording || status === "starting"}
        disabled={disabled || status === "transcribing"}
        onClick={toggle}
        className={`select-none transition duration-200 active:scale-95 ${
          // "!" so these win over the pill's own border and surface colours
          recording ? "border-a! bg-a-soft! text-a-ink! ring-4 ring-a/15" : status === "starting" ? "border-a! text-a-ink!" : "hover:border-ink-3! hover:bg-surface-2!"
        }`}
      >
        {/* While the mic is on: a pulsing dot instead of the mic icon. */}
        {recording && (
          <span aria-hidden className="relative flex size-[18px] items-center justify-center">
            <span className="absolute size-3 animate-ping rounded-full bg-a/50 motion-reduce:animate-none" />
            <span className="relative size-2.5 rounded-full bg-a" />
          </span>
        )}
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
