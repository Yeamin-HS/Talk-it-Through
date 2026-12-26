"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ShowPassword } from "@/components/ui/ShowPassword";
import { TextField } from "@/components/ui/TextField";
import { NAME_MAX, cleanName } from "@/lib/account";

const MESSAGES = {
  name: `Please write a name with letters, up to ${NAME_MAX} characters, and not a username like c1a.`,
  name_taken: "This name is already in use. Please choose a different one.",
  wrong_password: "That password is incorrect.",
  locked: "Too many tries. Please wait 10 minutes and try again.",
  server: "Something went wrong. Please try again.",
} as const;

type ErrorKey = keyof typeof MESSAGES;

// Account card: change the name shown in sessions and used to log in (spec §6.1.11).
// Asks for the current password, so a partner holding this phone can't change it.
export default function NameForm({ current, username }: { current: string | null; username: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [saved, setSaved] = useState(false);

  function toggle(next: boolean) {
    setOpen(next);
    setName(current ?? "");
    setPassword("");
    setShow(false);
    setError(null);
    setSaved(false);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!cleanName(name)) return setError("name");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/name", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, password }),
      });
      if (res.status === 401) return router.replace("/login");
      if (res.ok) {
        toggle(false);
        setSaved(true);
        router.refresh(); // the name in the header, this card and the avatar
      } else {
        const data = await res.json().catch(() => ({}));
        setError(typeof data.error === "string" && Object.hasOwn(MESSAGES, data.error) ? data.error : "server");
      }
    } catch {
      setError("server");
    }
    setBusy(false);
  }

  if (!open) {
    return (
      <>
        <Button variant="secondary" onClick={() => toggle(true)}>
          {current ? "Change name" : "Add a name"}
        </Button>
        {saved && (
          <p role="status" className="text-small text-ink-2">
            Saved. You can log in with this name or with {username}.
          </p>
        )}
      </>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <TextField
        label="New name"
        helper="Your partner and the AI facilitator will see this name. You can also log in with it."
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoComplete="off"
        maxLength={NAME_MAX}
        required
      />
      <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
      <TextField
        label="Your password"
        type={show ? "text" : "password"}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoCapitalize="none"
        autoCorrect="off"
        autoComplete="current-password"
        spellCheck={false}
        required
        trailing={<ShowPassword show={show} onToggle={() => setShow((s) => !s)} />}
      />
      <Link href="/forgot" className="-my-3 inline-flex min-h-11 items-center self-start text-label text-ink underline underline-offset-4">
        Forgot password?
      </Link>
      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-3 text-small text-danger">
          {MESSAGES[error]}
        </p>
      )}
      <Button type="submit" disabled={busy || !name.trim() || !password}>
        {busy ? "Saving…" : "Save name"}
      </Button>
      <Button variant="ghost" onClick={() => toggle(false)} disabled={busy}>
        Cancel
      </Button>
    </form>
  );
}
