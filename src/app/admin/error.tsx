"use client";

import AskH from "@/components/admin/AskH";

export default function WorkspaceError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="mx-auto max-w-xl space-y-4 p-6 text-slate-950">
    <h1 className="text-2xl font-semibold">Something went wrong</h1>
    <p>Check your connection and try again. If you were saving something, check whether it saved before you enter it again.</p>
    <button type="button" className="min-h-11 rounded-xl bg-purple-950 px-5 text-white" onClick={reset}>Try again</button>
    <a href="/admin" className="ml-4 inline-flex min-h-11 items-center underline">Go to Home</a>
    <AskH />
  </main>;
}
