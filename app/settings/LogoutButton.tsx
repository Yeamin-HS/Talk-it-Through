"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";

export default function LogoutButton() {
  const router = useRouter();
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
  }
  return (
    <Button variant="secondary" onClick={logout}>
      Log out
    </Button>
  );
}
