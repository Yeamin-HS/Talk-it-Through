"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";

// Bangla version of the promise, plus the points from spec §8 that the
// one-screen summary leaves out. Shown under "Read the full consent form".
const MORE_EN = [
  "Your research team gave you the full consent form separately. Ask them if you need another copy.",
  "Either of you can pause or leave a session at any time.",
  "The research team exports only usage counts and survey answers, never your conversations.",
];
const PROMISE_BN = [
  "এই অ্যাপ আপনাদের একে অপরকে বুঝতে সাহায্য করে। কে ঠিক, তা কখনো বিচার করে না।",
  "আপনি যা লেখেন তা গোপন থাকে। আপনার সঙ্গী শুধু সেই সারাংশ দেখবেন যা আপনারা দুজনেই নিশ্চিত করেছেন।",
  "আপনারা দুজনেই না চাইলে কিছুই সংরক্ষণ হয় না। আপনি যেকোনো সময় নিজের লেখা মুছে ফেলতে পারেন।",
  "বার্তাগুলো একটি বাইরের AI সেবা (OpenRouter) প্রক্রিয়া করে। পুরো নাম, কর্মস্থল বা পরিচয় প্রকাশ করে এমন তথ্য লিখবেন না।",
  "ক্ষতি বা বিপদের কথা লিখলে সেশন থেমে যাবে এবং সাহায্যের তথ্য শুধু আপনাকে দেখানো হবে।",
  "আপনারা যে কেউ যেকোনো সময় বিরতি নিতে বা বেরিয়ে যেতে পারেন। গবেষণা দল শুধু ব্যবহারের হিসাব ও জরিপের উত্তর নেয়, আপনাদের কথোপকথন কখনো নয়।",
];

// Renders as direct children of the page column (display: contents).
export default function ConsentForm() {
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch("/api/auth/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // One checkbox covers both: "I'm 18 or older and I agree…"
        body: JSON.stringify({ adult: agreed, agree: agreed }),
      });
      if (res.status === 401) return router.replace("/login");
      if (res.ok) return router.replace("/home");
    } catch {}
    setFailed(true);
    setBusy(false);
  }

  return (
    <form onSubmit={onSubmit} className="contents">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden
          className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md peer-focus-visible:ring-2 peer-focus-visible:ring-ink-3 ${
            agreed ? "bg-action" : "border-2 border-border bg-surface"
          }`}
        >
          {agreed && <Icon name="check-16-white" />}
        </span>
        <span className="text-body text-ink">
          I&apos;m 18 or older and I agree to take part in this study. I can stop at any time.
        </span>
      </label>

      {failed && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-3 text-small text-danger">
          Something went wrong. Please try again.
          <span lang="bn" className="block">কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।</span>
        </p>
      )}

      <Button type="submit" disabled={!agreed || busy}>
        I agree, continue
      </Button>
      <Button variant="ghost" aria-expanded={more} aria-controls="consent-more" onClick={() => setMore((m) => !m)}>
        {more ? "Hide the full consent form" : "Read the full consent form"}
      </Button>

      {more && (
        <Card id="consent-more" className="flex flex-col gap-3 p-4 text-small text-ink-2">
          {MORE_EN.map((t) => (
            <p key={t}>{t}</p>
          ))}
          <hr className="border-border" />
          <p className="text-label text-ink">বাংলায়</p>
          {PROMISE_BN.map((t) => (
            <p key={t} lang="bn" className="text-bangla">
              {t}
            </p>
          ))}
        </Card>
      )}
    </form>
  );
}
