"use client";

import { useRef, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { TextArea } from "@/components/ui/TextArea";
import { Toggle } from "@/components/ui/Toggle";

// Screen 21 controls (DESIGN.md §4, spec DR8, DR9, DR10, T4, T5, G17). Each change is
// saved at once; About me is saved a moment after typing stops.
type Language = "mixed" | "english" | "bangla";
type Tone = "friend" | "advisor";
export type SettingsValues = {
  outputLanguage: Language;
  tone: Tone;
  notifications: "low" | "off";
  rememberPast: boolean;
  aboutMe: string;
};

// DR9: the register each tone gives, in each output language (a fixed sample, no AI call).
const PREVIEW: Record<Language, Record<Tone, { text: string; lang?: string }>> = {
  mixed: {
    friend: { text: "Eta shotti kothin laglo. Aro ektu bolbe?" },
    advisor: { text: "Eta kothin mone hocche. Apni ki aro ektu bolben?" },
  },
  english: {
    friend: { text: "That sounds really hard. Want to tell me a bit more?" },
    advisor: { text: "That sounds difficult. Could you tell me a little more about what happened?" },
  },
  bangla: {
    friend: { text: "এটা সত্যিই কঠিন লাগছে। আরেকটু বলবে?", lang: "bn" },
    advisor: { text: "এটা কঠিন মনে হচ্ছে। আপনি কি আরেকটু বলবেন?", lang: "bn" },
  },
};

export function SettingsForm({ initial, partnerLabel, max }: { initial: SettingsValues; partnerLabel: string; max: number }) {
  const [v, setV] = useState(initial);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function save(patch: Partial<SettingsValues>) {
    setStatus("saving");
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }).catch(() => null);
    setStatus(res?.ok ? "saved" : "error");
  }
  function set<K extends keyof SettingsValues>(key: K, value: SettingsValues[K]) {
    setV((x) => ({ ...x, [key]: value }));
    if (key === "aboutMe") {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => save({ aboutMe: value as string }), 800);
    } else {
      save({ [key]: value });
    }
  }
  const preview = PREVIEW[v.outputLanguage][v.tone];

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h2 className="text-label text-ink">Language for the AI&apos;s replies</h2>
        <SegmentedControl
          label="Language for the AI's replies"
          value={v.outputLanguage}
          onChange={(x) => set("outputLanguage", x)}
          options={[
            { value: "mixed", label: "As I write" },
            { value: "english", label: "English" },
            { value: "bangla", label: "বাংলা", lang: "bn" },
          ]}
        />
        <p className="text-small text-ink-3">
          &ldquo;As I write&rdquo; answers in the language you use: English, Bangla or Banglish. Summaries, the shared view and
          options are always in English, so you both read the same words.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-label text-ink">Tone</h2>
        <SegmentedControl
          label="Tone"
          value={v.tone}
          onChange={(x) => set("tone", x)}
          options={[
            { value: "friend", label: "Friend" },
            { value: "advisor", label: "Advisor" },
          ]}
        />
        <div className="flex flex-col gap-1 rounded-xl bg-ai-soft px-3.5 py-3" aria-live="polite">
          <p className="text-overline text-ai-ink">PREVIEW</p>
          <p lang={preview.lang} className="text-body text-ink">
            &ldquo;{preview.text}&rdquo;
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <h2 className="min-w-0 flex-1 text-label text-ink">
            <label htmlFor="about-me">About me</label>
          </h2>
          <Chip tone="Private">Private</Chip>
        </div>
        <TextArea
          id="about-me"
          own={false}
          minHeight={96}
          value={v.aboutMe}
          onChange={(e) => set("aboutMe", e.target.value)}
          maxLength={max}
          placeholder="For example: I get quiet when I'm upset, and I need a little time before talking."
        />
        <p className="text-small text-ink-3">Shapes the tone of replies. It is never quoted to {partnerLabel}.</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-label text-ink">Notifications</h2>
        <SegmentedControl
          label="Notifications"
          value={v.notifications}
          onChange={(x) => set("notifications", x)}
          options={[
            { value: "low", label: "Low" },
            { value: "off", label: "Off" },
          ]}
        />
      </section>

      <Card className="flex flex-col gap-2 p-4">
        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1 text-body font-medium text-ink">Remember past sessions</p>
          <Toggle label="Remember past sessions" checked={v.rememberPast} onChange={(x) => set("rememberPast", x)} />
        </div>
        <p className="text-small text-ink-2">
          Off by default. Both of you must turn it on, and either can tap &ldquo;Forget this&rdquo;.
        </p>
      </Card>

      <p className="-my-3 min-h-5 text-small text-ink-3" role="status" aria-live="polite">
        {status === "saving" ? "Saving…" : status === "saved" ? "Saved." : status === "error" ? "Couldn't save. Please try again." : ""}
      </p>
    </div>
  );
}
