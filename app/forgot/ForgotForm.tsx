"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Note } from "@/components/ui/Note";
import { ShowPassword } from "@/components/ui/ShowPassword";
import { TextField } from "@/components/ui/TextField";
import { passwordOk } from "@/lib/account";

const MESSAGES = {
  invalid: [
    "The username or the password from your research team is incorrect.",
    "ইউজারনেম বা রিসার্চ টিমের দেওয়া পাসওয়ার্ড সঠিক নয়।",
  ],
  locked: [
    "Too many tries. Please wait 10 minutes and try again.",
    "অনেকবার ভুল হয়েছে। ১০ মিনিট পরে আবার চেষ্টা করুন।",
  ],
  setup: [
    "This account hasn't been set up yet. Log in with the password your research team gave you.",
    "এই অ্যাকাউন্ট এখনো সেটআপ করা হয়নি। রিসার্চ টিমের দেওয়া পাসওয়ার্ড দিয়ে লগইন করুন।",
  ],
  password: ["This password is too long. Please choose a shorter one.", "পাসওয়ার্ডটি বেশি বড়। ছোট একটি দিন।"],
  mismatch: ["The two new passwords are not the same.", "নতুন পাসওয়ার্ড দুটি মিলছে না।"],
  server: ["Something went wrong. Please try again.", "কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।"],
} as const;

type ErrorKey = keyof typeof MESSAGES;

// Renders as direct children of the page column (display: contents).
export default function ForgotForm() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [given, setGiven] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [showGiven, setShowGiven] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!passwordOk(password)) return setError("password");
    if (password !== again) return setError("mismatch");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, givenPassword: given, password }),
      });
      if (res.ok) return router.replace("/login?reason=ready");
      const data = await res.json().catch(() => ({}));
      setError(typeof data.error === "string" && Object.hasOwn(MESSAGES, data.error) ? data.error : "server");
    } catch {
      setError("server");
    }
    setBusy(false);
  }

  const plain = { autoCapitalize: "none", autoCorrect: "off", spellCheck: false, required: true } as const;

  return (
    <form onSubmit={onSubmit} className="contents" noValidate>
      <TextField
        label="Username"
        helper="The one your research team gave you, not your name."
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        autoComplete="username"
        placeholder="c1a"
        {...plain}
      />
      <TextField
        label="Password from your research team"
        type={showGiven ? "text" : "password"}
        value={given}
        onChange={(e) => setGiven(e.target.value)}
        autoComplete="off"
        {...plain}
        trailing={<ShowPassword show={showGiven} onToggle={() => setShowGiven((s) => !s)} />}
      />
      <TextField
        label="New password"
        helper="Anything you'll remember."
        type={showNew ? "text" : "password"}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="new-password"
        {...plain}
        trailing={<ShowPassword show={showNew} onToggle={() => setShowNew((s) => !s)} />}
      />
      <TextField
        label="New password again"
        type={showNew ? "text" : "password"}
        value={again}
        onChange={(e) => setAgain(e.target.value)}
        autoComplete="new-password"
        {...plain}
      />

      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-3 text-small text-danger">
          {MESSAGES[error][0]}
          <span lang="bn" className="block">{MESSAGES[error][1]}</span>
        </p>
      )}

      <Button type="submit" disabled={busy || !username.trim() || !given || !password || !again}>
        {busy ? "Saving…" : "Save new password"}
      </Button>
      <ButtonLink href="/login" variant="ghost">
        Back to log in
      </ButtonLink>

      <Note tone="Info">
        Lost the password from your research team too? Contact them and they will give you a new one.
        <span lang="bn" className="block">
          রিসার্চ টিমের দেওয়া পাসওয়ার্ডও হারিয়ে গেছে? তাদের সাথে যোগাযোগ করুন, তারা নতুন একটি দেবে।
        </span>
      </Note>
    </form>
  );
}
