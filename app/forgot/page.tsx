import { WebHeader } from "@/components/ui/WebHeader";
import ForgotForm from "./ForgotForm";

// Forgotten password (spec §6.1.10): the username and password the research team gave allow
// a new password. Open to everyone, signed in or not. No Figma screen; laid out like /setup.
export default function ForgotPage() {
  return (
    <>
      <WebHeader />
      <main className="flex w-full flex-1 justify-center lg:py-12">
        <div className="flex w-full max-w-[480px] flex-col gap-5 px-4 py-6 lg:p-0">
          <p className="text-overline text-ink-3">FORGOT PASSWORD</p>
          <div className="flex flex-col gap-2">
            <h1 className="text-display text-ink">Choose a new password</h1>
            <p className="text-body text-ink-2">
              Enter the username and password your research team gave you at the start. Then choose a new password.
            </p>
            <p lang="bn" className="text-bangla text-ink-3">
              শুরুতে রিসার্চ টিমের দেওয়া ইউজারনেম ও পাসওয়ার্ড দিন। তারপর একটি নতুন পাসওয়ার্ড দিন।
            </p>
          </div>
          <ForgotForm />
        </div>
      </main>
    </>
  );
}
