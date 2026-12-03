"use client";

import AskH from "@/components/admin/AskH";

export default function WorkspaceError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="mx-auto max-w-xl space-y-4 p-6 text-slate-950">
    <h1 className="text-2xl font-semibold">This workspace could not open</h1>
    <p>Check your connection, then try opening it again. If a save was interrupted, check the saved records before entering it again.</p>
    <button type="button" className="min-h-11 rounded-xl bg-purple-950 px-5 text-white" onClick={reset}>Try again</button>
    <a href="/admin" className="ml-4 inline-flex min-h-11 items-center underline">My workspace</a>
    <AskH />
  </main>;
}
