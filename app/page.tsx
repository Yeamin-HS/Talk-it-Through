// Placeholder landing page for M1. Login (M2) and Home (M3) replace this flow.
export default function Page() {
  return (
    <main className="flex flex-1 flex-col justify-center gap-6">
      <div className="flex gap-2" aria-hidden>
        <span className="h-3 w-3 rounded-full bg-partner-a" />
        <span className="h-3 w-3 rounded-full bg-partner-b" />
      </div>
      <h1 className="text-3xl font-semibold leading-tight">
        Let&apos;s Talk It Through
        <span className="mt-1 block text-2xl font-medium text-muted">চলো একসাথে কথা বলি</span>
      </h1>
      <p className="text-lg text-muted">
        Helps you understand each other; doesn&apos;t decide who is right.
      </p>
      <p className="rounded-2xl border border-line bg-white p-4 text-muted">
        Prototype setup in progress. Login comes next.
      </p>
    </main>
  );
}
