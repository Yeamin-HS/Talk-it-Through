"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Note } from "@/components/ui/Note";
import { TextField } from "@/components/ui/TextField";

const MESSAGES = {
  invalid: ["Username or password is incorrect.", "ইউজারনেম বা পাসওয়ার্ড সঠিক নয়।"],
  locked: [
    "Too many tries. Please wait 10 minutes and try again.",
    "অনেকবার ভুল হয়েছে। ১০ মিনিট পরে আবার চেষ্টা করুন।",
  ],
  server: ["Something went wrong. Please try again.", "কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।"],
} as const;

type ErrorKey = keyof typeof MESSAGES;

// Renders as direct children of the page column (display: contents) so the
// Figma spacing between fields, button and note is kept.
export default function LoginForm({ replaced }: { replaced: boolean }) {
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
        router.replace(data.needsConsent ? "/consent" : "/home");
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
      {replaced && !error && (
        <Note tone="Info" role="status">
          You were signed in on another device.
          <span lang="bn" className="block">আপনি অন্য একটি ডিভাইসে সাইন ইন করেছেন।</span>
        </Note>
      )}

      <TextField
        label="Username"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        autoCapitalize="none"
        autoCorrect="off"
        autoComplete="username"
        spellCheck={false}
        placeholder="c01-a"
        required
      />

      <TextField
        label="Password"
        helper="Passwords are case-sensitive."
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
            aria-label={show ? "Hide password" : "Show password"}
            aria-pressed={show}
            className="flex size-11 shrink-0 items-center justify-center rounded-xl"
          >
            <Icon name={show ? "eyeoff-24-ink" : "eye-24-ink"} />
          </button>
        }
      />

      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-3 text-small text-danger">
          {MESSAGES[error][0]}
          <span lang="bn" className="block">{MESSAGES[error][1]}</span>
        </p>
      )}

      <Button type="submit" disabled={busy || !username || !password}>
        {busy ? "Logging in…" : "Log in"}
      </Button>

      <Note tone="Private">
        There&apos;s no sign-up. Your research team made this account, and only you and your
        partner are linked to it.
      </Note>

      <p className="text-center text-small text-ink-3">
        Trouble logging in? Contact your research team.
      </p>
    </form>
  );
}
