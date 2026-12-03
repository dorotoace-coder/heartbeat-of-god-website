"use client";

import { useState } from "react";
import { Share2 } from "lucide-react";

export default function ShareTraining({ moduleId, title }: { moduleId: string; title: string }) {
  const [message, setMessage] = useState("");
  const [manualLink, setManualLink] = useState("");
  const [busy, setBusy] = useState(false);

  async function share() {
    if (busy) return;
    const url = new URL("/admin", window.location.origin);
    url.searchParams.set("view", "training");
    url.searchParams.set("course", moduleId);
    setBusy(true);
    setMessage("");
    setManualLink("");
    try {
      if (navigator.share) {
        await navigator.share({ title: title + " · Training", url: url.href });
      } else {
        await navigator.clipboard.writeText(url.href);
        setMessage("Training link copied. Paste it into your message.");
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setManualLink(url.href);
      setMessage("Select and copy the training link below.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="mb-5 space-y-2 print:hidden">
    <button type="button" disabled={busy} onClick={() => void share()}
      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-purple-200 bg-white px-4 text-sm font-semibold text-purple-950">
      <Share2 size={17} aria-hidden="true" />{busy ? "Preparing link…" : "Share training link"}
    </button>
    <p className="text-sm text-slate-600">Recipients sign in with their own account and need access to this course.</p>
    <p role="status" className="text-sm">{message}</p>
    {manualLink && <label className="block text-sm">Training link
      <input readOnly value={manualLink} onFocus={event => event.currentTarget.select()}
        className="mt-1 min-h-11 w-full rounded-lg border p-3" />
    </label>}
  </div>;
}
