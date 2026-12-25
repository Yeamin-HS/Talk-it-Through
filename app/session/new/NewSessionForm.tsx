"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { OptionCard } from "@/components/ui/OptionCard";
import { Note } from "@/components/ui/Note";
import { TextArea } from "@/components/ui/TextArea";
import { LimitSheet } from "@/components/session/SessionLimit";
import { restingText } from "@/components/session/resting";
import { TOPIC_OPTIONS } from "@/components/session/topics";
import { NOTE_MAX, type TopicType } from "@/lib/session/machine";

export default function NewSessionForm({
  partnerLabel,
  initialTopic,
  limitReached,
}: {
  partnerLabel: string;
  initialTopic: TopicType;
  limitReached: boolean;
}) {
  const router = useRouter();
  const [topic, setTopic] = useState<TopicType>(initialTopic);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [limited, setLimited] = useState(limitReached);
  const [resting, setResting] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch("/api/session/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topicType: topic, note }),
      });
      const data = await res.json().catch(() => ({}));
      // 409 = an open session already exists: go to it (§7.1).
      if ((res.ok || res.status === 409) && data.id) return router.push(`/session/${data.id}`);
      if (data.error === "session_limit") {
        setLimited(true);
        setBusy(false);
        return;
      }
      if (res.status === 503 && data.until) {
        setResting(data.until);
        setBusy(false);
        return;
      }
    } catch {}
    setFailed(true);
    setBusy(false);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-[18px] px-4 py-6 lg:p-0">
      <fieldset className="flex flex-col gap-[18px]">
        <legend className="mb-[18px] text-title text-ink">What would you like to talk about?</legend>
        {TOPIC_OPTIONS.map((o) => (
          <OptionCard
            key={o.type}
            name="topic"
            value={o.type}
            checked={topic === o.type}
            onChange={() => setTopic(o.type)}
            title={o.title}
            description={o.description}
            icon={o.glyph}
          />
        ))}
      </fieldset>

      <div className="flex flex-col gap-2">
        <TextArea
          id="note"
          label={`A short note to ${partnerLabel}`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={NOTE_MAX}
          placeholder="Hey, can we talk about the Eid plans tonight? No rush, whenever you're free."
        />
        <p className="text-small text-ink-3">
          {partnerLabel} will see this note when you invite them. It&apos;s the first thing they read,
          so keep it gentle.
        </p>
      </div>

      {resting && (
        <Note tone="Info" role="alert">
          {restingText(resting).en}
          <span lang="bn" className="block">{restingText(resting).bn}</span>
        </Note>
      )}

      {failed && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-3 text-small text-danger">
          Something went wrong. Please try again.
          <span lang="bn" className="block">কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।</span>
        </p>
      )}

      <LimitSheet open={limited} onClose={() => router.push("/home")} />

      <Button type="submit" disabled={busy}>
        {busy ? "Sending…" : `Invite ${partnerLabel}`}
      </Button>
    </form>
  );
}
