"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import Link from "next/link";
import { supabase } from "@/lib/supabase";
import type { JourneyState } from "@/lib/journey/types";

export default function WelcomeJourney({ name, automatic, showTrigger = true, openRequest = 0 }: {
  name: string; automatic: boolean;
  /** The calm home hides the banner button and opens the journey from its menu instead. */
  showTrigger?: boolean; openRequest?: number;
}) {
  const [journey, setJourney] = useState<JourneyState | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const handledRequest = useRef(0);

  const load = useCallback(async (open = false) => {
    const result = await supabase.rpc("learning_journey_state");
    if (result.error || !Array.isArray(result.data?.courses)) {
      setMessage("We couldn’t open the welcome page. Check your connection and try again.");
      return;
    }
    setMessage("");
    setJourney(result.data as JourneyState);
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  useEffect(() => {
    if (journey && !journey.welcomed_at && automatic && !dialog.current?.open) dialog.current?.showModal();
  }, [journey, automatic]);
  useEffect(() => {
    if (!openRequest || handledRequest.current === openRequest) return;
    if (!journey) {
      // Still loading or failed: try again; this effect opens the dialog once it arrives.
      const timer = window.setTimeout(() => void load(), 0);
      return () => window.clearTimeout(timer);
    }
    handledRequest.current = openRequest;
    if (!dialog.current?.open) dialog.current?.showModal();
  }, [openRequest, journey, load]);

  async function update(dismiss: boolean, emails: boolean | null = null) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await supabase.rpc("learning_journey_update", { p_dismiss: dismiss, p_training_emails: emails });
      if (result.error) throw result.error;
      setJourney(current => current ? { ...current, welcomed_at: dismiss ? new Date().toISOString() : current.welcomed_at,
        training_emails: emails ?? current.training_emails } : current);
      if (dismiss) dialog.current?.close();
      else setMessage(emails ? "Training emails enabled." : "Training emails turned off.");
    } catch {
      setMessage("Your choice could not be saved. Please try again.");
    } finally { setBusy(false); }
  }

  const firstName = name.trim().split(/\s+/)[0];
  return <div className={showTrigger ? "border-b border-pulse-100 bg-white px-5 py-2 text-pulse-950 print:hidden" : "text-pulse-950 print:hidden"}>
    {showTrigger && <button type="button" onClick={() => {
      if (journey) dialog.current?.showModal();
      else void load(true);
    }} className="min-h-11 text-sm font-semibold underline underline-offset-4">Getting started</button>}
    {!journey && message && (showTrigger || openRequest > 0) && <p role="status" className={showTrigger ? "text-sm" : "px-5 py-2 text-sm"}>{message}</p>}
    <dialog ref={dialog} aria-labelledby="journey-title"
      onCancel={() => { if (!busy) void update(true); }}
      className="m-auto max-h-[90dvh] w-[90vw] max-w-md overflow-y-auto rounded-3xl border border-pulse-100 bg-pulse-25 p-0 text-slate-950 shadow-2xl backdrop:bg-pulse-950/45">
      <div className="p-6 sm:p-8">
        <p className="font-semibold text-pulse-800">Heartbeat of God</p>
        <h2 id="journey-title" className="mt-2 break-words font-serif text-3xl">Welcome{firstName && !firstName.includes("@") ? ", " + firstName : " home"}.</h2>
        <p className="mt-3 text-lg">You belong here.</p>
        <p className="mt-2 leading-6">Use Pulse OS to learn, see your duties and find help.</p>
        <p className="my-5 border-l-2 border-pulse-300 pl-3 leading-6">
          God has given each of us a gift. Let’s use it to serve one another.
          <span className="block text-sm font-semibold text-pulse-800">1 Peter 4:10</span>
        </p>
        <button type="button" disabled={busy} onClick={() => void update(true)}
          className="min-h-12 w-full rounded-xl bg-pulse-950 px-5 font-semibold text-white">{busy ? "Saving…" : "Continue"}</button>
        <details className="mt-2">
          <summary className="min-h-11 cursor-pointer py-3 font-medium text-pulse-900">More options</summary>
          <p className="mb-2 text-sm">Win souls. Build believers. Send lights.</p>
          <nav aria-label="Getting started" className="grid divide-y divide-pulse-100">
            {[
              [journey?.profile_complete ? "My profile" : "Complete my profile", "/admin?view=profile"],
              ["My training", "/admin?view=training"],
              ["Find a place to serve", "/departments"],
            ].map(([label,href]) => <Link key={href} href={href}
              onClick={() => { void update(true); dialog.current?.close(); }}
              className="flex min-h-11 items-center justify-between font-medium text-pulse-900">{label}<span aria-hidden>→</span></Link>)}
          </nav>
          <label className="mt-2 flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" checked={journey?.training_emails ?? false} disabled={busy || !journey}
              onChange={event => void update(false, event.target.checked)} className="h-5 w-5 shrink-0" />
            <span>Email me my training results and tell me when I finish a course.</span>
          </label>
        </details>
        <p role="status" className="text-sm">{message}</p>
        {message && !busy && <button type="button" onClick={() => dialog.current?.close()} className="min-h-11 underline">Close</button>}
      </div>
    </dialog>
  </div>;
}
