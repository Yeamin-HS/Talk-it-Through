import { requirePageUser } from "@/lib/auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

// "/" sends signed-in users Home; requirePageUser handles /login and /consent.
export default async function Page() {
  await requirePageUser();
  redirect("/home");
}
