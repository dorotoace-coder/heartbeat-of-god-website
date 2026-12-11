"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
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

  const load = useCallback(async () => {
    const result = await supabase.rpc("learning_journey_state");
    if (result.error || !Array.isArray(result.data?.courses)) {
      setMessage("Your journey could not load. Try again when your connection is ready.");
      return;
    }
    setJourney(result.data as JourneyState);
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
  const foundation = journey?.courses?.find(course => course.id === "foundation");
  const steps = [
    { label: "Complete your profile", done: journey?.profile_complete, href: "/admin?view=profile" },
    { label: "Connect with the church", done: journey?.membership_reviewed, href: "/admin?view=profile" },
    { label: "Grow through Foundation School", done: foundation?.approved, href: "/admin?view=training&course=foundation" },
    { label: "Discover your gifts", done: false, href: "/departments" },
    { label: "Find your place to serve", done: journey?.serving, href: "/departments" },
  ];
  return <div className={showTrigger ? "border-b border-purple-100 bg-white px-5 py-2 text-purple-950 print:hidden" : "text-purple-950 print:hidden"}>
    {showTrigger && <button type="button" onClick={() => {
      if (journey) dialog.current?.showModal();
      else void load();
    }} className="min-h-11 text-sm font-semibold underline underline-offset-4">My welcome &amp; journey</button>}
    {!journey && message && (showTrigger || openRequest > 0) && <p role="status" className={showTrigger ? "text-sm" : "px-5 py-2 text-sm"}>{message}</p>}
    <dialog ref={dialog} aria-labelledby="journey-title"
      onCancel={event => { event.preventDefault(); void update(true); }}
      className="m-auto max-h-[90dvh] w-[90vw] max-w-2xl overflow-y-auto rounded-3xl border border-purple-100 bg-[#fcfaff] p-0 text-slate-950 shadow-2xl backdrop:bg-purple-950/45">
      <div className="p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <Image src="/pastor-amos-portrait-2026.jpg" alt="Pastor Amos Unogwu" width={96} height={112}
            className="h-28 w-24 shrink-0 rounded-2xl object-cover object-top" />
          <div><p className="text-sm text-purple-700">Heartbeat of God</p>
            <h2 id="journey-title" className="mt-1 font-serif text-3xl">Welcome{firstName ? ", " + firstName : " home"}.</h2>
            <p className="mt-2 text-sm leading-6">You are valued, and we’re glad you’re here. There is a place for you to belong, grow and serve.</p>
            <p className="mt-2 text-xs text-slate-600">Pastor Amos Unogwu · Senior Pastor</p>
          </div>
        </div>
        <p className="mt-5 leading-7">Our vision is to bring men into the sense of God’s divine presence. Together, we seek to win souls, build believers and send lights.</p>
        <h3 className="mt-6 text-lg font-semibold">Your next steps</h3>
        <ol className="mt-3 space-y-2">{steps.map(step => <li key={step.label}>
          <Link href={step.href} onClick={() => { void update(true); dialog.current?.close(); }}
            className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-purple-100 bg-white px-4 py-3 text-sm">
            {step.label}<span className="text-xs text-purple-700">{step.done ? "Recorded" : "Explore →"}</span>
          </Link>
        </li>)}</ol>
        <p className="mt-3 text-sm text-slate-600">The ministry team reviews membership details and agrees training and serving assignments with you.</p>
        <label className="mt-5 flex items-start gap-3 rounded-xl bg-purple-50 p-4 text-sm leading-6">
          <input type="checkbox" checked={journey?.training_emails ?? false} disabled={busy || !journey}
            onChange={event => void update(false, event.target.checked)} className="mt-1 h-5 w-5 shrink-0" />
          <span>Email me my training results and course completion updates. I can change this choice here anytime.</span>
        </label>
        <p role="status" className="mt-3 text-sm">{message}</p>
        <button type="button" disabled={busy} onClick={() => void update(true)}
          className="mt-3 min-h-11 rounded-xl bg-purple-950 px-5 font-semibold text-white">{busy ? "Saving…" : "Continue my journey"}</button>
      </div>
    </dialog>
  </div>;
}
