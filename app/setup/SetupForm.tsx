"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Note } from "@/components/ui/Note";
import { TextField } from "@/components/ui/TextField";
import { NAME_MAX, cleanName, passwordOk } from "@/lib/account";

const MESSAGES = {
  name: [
    `Please write a name with letters, up to ${NAME_MAX} characters.`,
    "অক্ষর দিয়ে একটি নাম লিখুন, সর্বোচ্চ ৩০ অক্ষর।",
  ],
  same_name: [
    "Your partner already uses this name. Please choose a different one.",
    "আপনার সঙ্গী এই নামটি ব্যবহার করছেন। অন্য একটি নাম দিন।",
  ],
  password: ["This password is too long. Please choose a shorter one.", "পাসওয়ার্ডটি বেশি বড়। ছোট একটি দিন।"],
  mismatch: ["The two passwords are not the same.", "পাসওয়ার্ড দুটি মিলছে না।"],
  server: ["Something went wrong. Please try again.", "কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।"],
} as const;

type ErrorKey = keyof typeof MESSAGES;

// Renders as direct children of the page column (display: contents).
export default function SetupForm({ username }: { username: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!cleanName(name)) return setError("name");
    if (!passwordOk(password)) return setError("password");
    if (password !== again) return setError("mismatch");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, password }),
      });
      if (res.ok) return router.replace("/login?reason=ready");
      if (res.status === 401 || res.status === 409) return router.replace("/login");
      const data = await res.json().catch(() => ({}));
      setError(data.error === "name" || data.error === "same_name" || data.error === "password" ? data.error : "server");
    } catch {
      setError("server");
    }
    setBusy(false);
  }

  const secret = {
    type: show ? "text" : "password",
    autoCapitalize: "none",
    autoCorrect: "off",
    autoComplete: "new-password",
    spellCheck: false,
    required: true,
  } as const;

  return (
    <form onSubmit={onSubmit} className="contents" noValidate>
      <TextField
        label="Your name"
        helper="Your partner and the AI facilitator will see this name. A first name or nickname is enough."
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoComplete="off"
        maxLength={NAME_MAX}
        required
      />
      {/* Lets password managers save the new password under the right username. */}
      <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
      <TextField
        label="New password"
        helper="Anything you'll remember."
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        {...secret}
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
      <TextField label="New password again" value={again} onChange={(e) => setAgain(e.target.value)} {...secret} />

      <Note tone="Info">
        Your username stays <strong className="font-semibold">{username}</strong>. Use it with your new password to log in.
        <span lang="bn" className="block">
          আপনার ইউজারনেম <strong className="font-semibold">{username}</strong> থাকবে। নতুন পাসওয়ার্ড দিয়ে লগইন করুন।
        </span>
      </Note>

      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-3 text-small text-danger">
          {MESSAGES[error][0]}
          <span lang="bn" className="block">{MESSAGES[error][1]}</span>
        </p>
      )}

      <Button type="submit" disabled={busy || !name.trim() || !password || !again}>
        {busy ? "Saving…" : "Save and log in again"}
      </Button>
    </form>
  );
}
