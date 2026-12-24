"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Note } from "@/components/ui/Note";
import { TextField } from "@/components/ui/TextField";
import type { Lang, LoginCopy } from "./copy";

const MESSAGES = {
  invalid: ["Username or password is incorrect.", "ইউজারনেম বা পাসওয়ার্ড সঠিক নয়।"],
  locked: [
    "Too many tries. Please wait 10 minutes and try again.",
    "অনেকবার ভুল হয়েছে। ১০ মিনিট পরে আবার চেষ্টা করুন।",
  ],
  server: ["Something went wrong. Please try again.", "কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।"],
} as const;

type ErrorKey = keyof typeof MESSAGES;

const NOTICES = {
  replaced: ["You were signed in on another device.", "আপনি অন্য একটি ডিভাইসে সাইন ইন করেছেন।"],
  ready: [
    "Saved. Now log in with the same username and your new password.",
    "সংরক্ষণ হয়েছে। এখন একই ইউজারনেম ও আপনার নতুন পাসওয়ার্ড দিয়ে লগইন করুন।",
  ],
} as const;

// Renders as direct children of the page column (display: contents) so the
// Figma spacing between fields, button and note is kept.
export default function LoginForm({ notice, t, lang }: { notice: keyof typeof NOTICES | null; t: LoginCopy["login"]; lang: Lang }) {
  // Errors and notices show both languages; the page's language comes first.
  const [first, second] = lang === "bn" ? ([1, 0] as const) : ([0, 1] as const);
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        router.replace(data.needsSetup ? "/setup" : data.needsConsent ? "/consent" : "/home");
        return;
      }
      setError(data.error === "locked" || data.error === "invalid" ? data.error : "server");
    } catch {
      setError("server");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={onSubmit} className="contents" noValidate>
      {notice && !error && (
        <Note tone="Info" role="status">
          <span lang={lang} className="block">{NOTICES[notice][first]}</span>
          <span lang={lang === "bn" ? "en" : "bn"} className="block">{NOTICES[notice][second]}</span>
        </Note>
      )}

      <TextField
        label={t.username}
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        autoCapitalize="none"
        autoCorrect="off"
        autoComplete="username"
        spellCheck={false}
        placeholder="c1a"
        required
      />

      <TextField
        label={t.password}
        helper={t.helper}
        type={show ? "text" : "password"}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoCapitalize="none"
        autoCorrect="off"
        autoComplete="current-password"
        spellCheck={false}
        required
        trailing={
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            aria-label={show ? t.hide : t.show}
            aria-pressed={show}
            className="flex size-11 shrink-0 items-center justify-center rounded-xl"
          >
            <Icon name={show ? "eyeoff-24-ink" : "eye-24-ink"} />
          </button>
        }
      />

      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-3 text-small text-danger">
          <span lang={lang} className="block">{MESSAGES[error][first]}</span>
          <span lang={lang === "bn" ? "en" : "bn"} className="block">{MESSAGES[error][second]}</span>
        </p>
      )}

      <Button type="submit" disabled={busy || !username || !password}>
        {busy ? t.busy : t.submit}
      </Button>

      <p className="text-small text-ink-2">{t.firstTime}</p>

      <Note tone="Private">{t.noSignup}</Note>
    </form>
  );
}
