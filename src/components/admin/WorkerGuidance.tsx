"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import HomeAction, { type Suggestion } from "./HomeAction";
import PulseHint from "./PulseHint";

type Receipt = { department: string; kind: "tour" | "course"; revision: number };
type Prompt = Receipt & { route: string; course: string | null };

function respond(item: Receipt, action: "later" | "reviewed") {
  return supabase.rpc("worker_guidance", {
    p_action: action, p_department: item.department, p_kind: item.kind, p_revision: item.revision,
  });
}

export function ReviewButton({ item, label }: { item: Receipt; label: string }) {
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  async function finish() {
    setState("busy");
    const { data, error } = await respond(item, "reviewed");
    if (error || data !== true) {
      // A completed assessment may have retired this reminder while the course was open.
      const next = await supabase.rpc("worker_guidance", { p_action: "next" });
      if (next.error || next.data) return setState("error");
    }
    window.location.replace("/admin");
  }
  return <div className="mt-3 print:hidden">
    <p className="mb-2 text-sm">Clear this reminder and return Home. Your assessment stays separate.</p>
    <button type="button" disabled={state === "busy"} onClick={finish}
      className="min-h-11 rounded-xl bg-pulse-950 px-4 text-sm font-semibold text-white">
      {state === "busy" ? "Saving…" : label}
    </button>
    {state === "error" && <p role="alert">Couldn’t clear this reminder. <a className="underline" href="/admin">Check Home for the latest version</a></p>}
  </div>;
}

export default function WorkerGuidance() {
  const [action, setAction] = useState<Suggestion | null>(null);
  const [item, setItem] = useState<Prompt | null>(null);
  const [state, setState] = useState("");
  const [hidden, setHidden] = useState("");
  useEffect(() => {
    let active = true;
    let loading = false;
    let lastCheck = 0;
    async function checkWork() {
      if (loading || document.hidden || Date.now() - lastCheck < 15000) return;
      loading = true;
      lastCheck = Date.now();
      try {
        const work = await supabase.rpc("home_reminder");
        if (active) setAction(!work.error && work.data?.kind ? work.data : null);
      } finally { loading = false; }
    }
    void supabase.rpc("worker_guidance", { p_action: "next" }).then(training => {
      if (active && !training.error && training.data?.department) setItem(training.data);
    });
    void checkWork();
    const timer = window.setInterval(checkWork, 300000);
    document.addEventListener("visibilitychange", checkWork);
    window.addEventListener("focus", checkWork);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", checkWork);
      window.removeEventListener("focus", checkWork);
    };
  }, []);
  const key = action && JSON.stringify([action.kind,action.service,action.target,action.due,action.urgent]);
  if (action && key && key !== hidden && (action.urgent || item?.kind !== "tour"))
    return <HomeAction action={action} onSkip={() => setHidden(key)} />;
  if (!item) return state ? <p role="status" className="mt-4 text-sm">{state}</p> : null;
  const tour = item.kind === "tour";
  const query = new URLSearchParams({ view: tour ? item.route : "training", guidance: item.department, revision: String(item.revision) });
  if (item.course) query.set("course", item.course);
  async function later(prompt: Prompt) {
    setState("Saving…");
    const { data, error } = await respond(prompt, "later");
    if (error || data !== true) return setState("Couldn’t postpone this. Refresh and try again.");
    setItem(null);
    setState("I’ll remind you next time you visit Home after 24 hours.");
  }
  return <section aria-label="A note from Wordie" className="mt-5 rounded-2xl border border-pulse-100 bg-pulse-50/60 p-4">
    <div className="flex items-center gap-2">
      <h2 className="font-semibold">{tour && item.revision === 1 ? "Welcome to " + item.department : item.department + (tour ? " tour updated" : " training · Revision " + item.revision)}</h2>
      <PulseHint label="Training reminders">Wordie shows one suggestion at a time. You can return to Help or Training from the menu.</PulseHint>
    </div>
    <p className="my-2 text-sm">{tour ? "I’ll show you each step. You can look around without saving anything." : "Your latest lessons are ready. Mark them reviewed when you’re done."}</p>
    <div className="flex flex-wrap items-center gap-x-4">
      <a href={"/admin?" + query} className="inline-flex min-h-11 items-center rounded-xl bg-pulse-950 px-4 font-semibold text-white">{tour ? "Start my tour" : "Review training"}</a>
      <button type="button" className="min-h-11 underline" disabled={state === "Saving…"} onClick={() => later(item)}>Remind me tomorrow</button>
    </div>
    <p role="status" className="text-sm">{state}</p>
  </section>;
}
