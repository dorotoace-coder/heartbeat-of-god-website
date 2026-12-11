"use client";

import { useRef, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import {
  attemptLabels, checkpointState, contactsFor, contactLabels, kindLabels, newcomerRejection, noResponseReady,
  outcomeLabels, stepLabels, stepWindows, wat, type NewcomerPlan, type Outcome, type Step,
} from "@/lib/followup/newcomer";
import type { OutreachWorker } from "./OutreachFollowupCard";

type HistoryEntry = { id: string; entry: string; step: Step | null; outcome: Outcome | null; note: string | null; owner_id: string | null; actor_id: string; occurred_at: string };
const entryLabels: Record<string, string> = {
  created: "Newcomer registered", assigned: "Follow-up person assigned", duplicate_linked: "Registered again, linked to this plan",
  permission_recorded: "Contact permission recorded", closed_no_response: "Closed as No response", reopened: "Reopened by the Follow-Up Lead",
  kept_closed: "Lead reviewed: kept closed",
};
const field = "mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white p-2";
const button = "min-h-11 rounded-lg border border-purple-200 bg-white px-4 font-semibold text-purple-950 disabled:opacity-50";
const stateText = { done: "Done", overdue: "Overdue", today: "Due today", upcoming: "Upcoming" } as const;
const stateStyle = { done: "bg-green-50 text-green-900", overdue: "bg-red-50 text-red-900", today: "bg-amber-50 text-amber-900", upcoming: "bg-slate-100 text-slate-800" } as const;

/** One newcomer's plan: three checkpoints, the follow-up person, attempts and contacts. */
export default function NewcomerFollowupCard({ plan, workers, userId, lead, onSaved, now = new Date() }: {
  plan: NewcomerPlan; workers: OutreachWorker[]; userId: string | null; lead: boolean; onSaved: (message: string) => void; now?: Date;
}) {
  const open = plan.status === "open";
  const owner = !!userId && plan.owner_id === userId;
  const canRecord = open && (owner || lead);
  const openSteps = plan.checkpoints.filter(item => !item.completed_at).map(item => item.step);
  const [step, setStep] = useState<Step>(openSteps[0] ?? "welcome");
  const [outcome, setOutcome] = useState<Outcome | "">("");
  const [note, setNote] = useState("");
  const [assignee, setAssignee] = useState(plan.owner_id ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const pending = useRef<{ id: string; signature: string } | null>(null);
  const ownerName = workers.find(worker => worker.user_id === plan.owner_id)?.full_name ?? (plan.owner_id ? "a team member" : null);
  const noResponse = noResponseReady(plan, now);
  const name = (id: string | null) => workers.find(worker => worker.user_id === id)?.full_name ?? "a staff member";

  /** Runs one change with a request id kept for an unconfirmed retry, so a retry never doubles a record. */
  async function run(signature: string, call: (id: string) => PromiseLike<{ error: { code?: string } | null; status: number }>, done: string) {
    if (busy) return;
    if (pending.current && pending.current.signature !== signature) { setMessage("The last save was not confirmed. Retry it unchanged, or refresh first."); return; }
    pending.current ??= { id: crypto.randomUUID(), signature };
    setBusy(true); setMessage("");
    try {
      const result = await call(pending.current.id);
      if (result.error) {
        if (result.status >= 400 && result.status < 500 && ![408, 409, 429].includes(result.status)) pending.current = null;
        setMessage(newcomerRejection(result.error.code) ?? "Not saved. Check your connection and retry the same details.");
        return;
      }
      pending.current = null; setNote(""); setOutcome(""); setHistory(null); setHistoryOpen(false);
      setMessage(done); onSaved(`${plan.full_name}: ${done}`);
    } catch { setMessage("Save unverified. Retry the same details before changing them."); }
    finally { setBusy(false); }
  }
  function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!outcome) { setMessage("Choose what happened."); return; }
    const payload = { p_followup: plan.id, p_step: step, p_outcome: outcome, p_note: note.trim() || null };
    void run(JSON.stringify(payload), id => supabase.rpc("newcomer_record", { p_request: id, ...payload }),
      outcomeLabels[outcome] + (outcome in attemptLabels ? " saved as an attempt." : " saved. Checkpoint complete."));
  }
  async function toggleHistory() {
    if (historyOpen) { setHistoryOpen(false); return; }
    setHistoryOpen(true); setHistoryError(false);
    if (history) return;
    const result = await supabase.from("newcomer_followup_events").select("id,entry,step,outcome,note,owner_id,actor_id,occurred_at")
      .eq("followup_id", plan.id).order("occurred_at", { ascending: false }).limit(100);
    setHistoryError(!!result.error);
    if (!result.error) setHistory(result.data as HistoryEntry[]);
  }

  const badge = plan.status === "open" ? ["Open", "bg-amber-50 text-amber-900"] : plan.status === "completed" ? ["Follow-up complete", "bg-green-50 text-green-900"]
    : plan.review_state === "awaiting" ? ["No response · Lead review", "bg-red-50 text-red-900"] : ["No response · reviewed", "bg-slate-100 text-slate-800"];
  return <article aria-label={`Newcomer ${plan.full_name}`} className="rounded-2xl border border-purple-100 bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h4 className="break-words font-semibold text-[#2e1252]">{plan.full_name}</h4>
        <p className="text-sm text-slate-600">{kindLabels[plan.kind]} · {ownerName ? `Follow-up person: ${ownerName}` : "No follow-up person yet"}</p>
      </div>
      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${badge[1]}`}>{badge[0]}</span>
    </div>
    {open && plan.phone && <a href={`tel:${plan.phone.replace(/[^0-9+]/g, "")}`} className="mt-2 inline-flex min-h-11 items-center break-all text-sm text-purple-900 underline">{plan.phone}</a>}
    <ol className="mt-3 space-y-2" aria-label="Checkpoints">
      {plan.checkpoints.map(item => {
        const state = checkpointState(item, now);
        return <li key={item.step} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#faf8fc] px-3 py-2 text-sm">
          <span><span className="font-semibold">{stepLabels[item.step]}</span> <span className="text-slate-600">{stepWindows[item.step]}</span><br />
            <span className="text-slate-600">{item.completed_at ? `Done ${wat(item.completed_at)}` : `Due ${wat(item.due_at)}`}{item.attempts ? ` · ${item.attempts} ${item.attempts === 1 ? "attempt" : "attempts"}` : ""}</span></span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${open || state === "done" ? stateStyle[state] : stateStyle.upcoming}`}>{open || state === "done" ? stateText[state] : "Closed"}</span>
        </li>;
      })}
    </ol>
    {plan.linked_registrations > 0 && <p className="mt-2 text-sm text-slate-600">Registered again {plan.linked_registrations === 1 ? "once" : `${plan.linked_registrations} times`}; those entries are linked to this plan.</p>}

    {canRecord && <details className="mt-3">
      <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-purple-900">Log an attempt or contact</summary>
      <form onSubmit={record} className="mt-2 grid gap-3 border-t border-purple-100 pt-3">
        <label>Checkpoint<select className={field} value={step} onChange={event => { setStep(event.target.value as Step); setOutcome(""); }} disabled={busy}>
          {openSteps.map(value => <option key={value} value={value}>{stepLabels[value]}</option>)}
        </select></label>
        <fieldset disabled={busy} className="grid gap-1">
          <legend className="font-semibold">Attempt <span className="font-normal text-slate-600">(no conversation yet)</span></legend>
          {(Object.keys(attemptLabels) as Outcome[]).map(value => <label key={value} className="flex min-h-11 items-center gap-2">
            <input type="radio" name={`outcome-${plan.id}`} value={value} checked={outcome === value} onChange={() => setOutcome(value)} />{outcomeLabels[value]}</label>)}
        </fieldset>
        <fieldset disabled={busy} className="grid gap-1">
          <legend className="font-semibold">Contact <span className="font-normal text-slate-600">(two-way, completes the checkpoint)</span></legend>
          {contactsFor(step).map(value => <label key={value} className="flex min-h-11 items-center gap-2">
            <input type="radio" name={`outcome-${plan.id}`} value={value} checked={outcome === value} onChange={() => setOutcome(value)} />{contactLabels[value]}</label>)}
        </fieldset>
        <label>Note (optional)<textarea className="block min-h-20 w-full rounded-lg border border-slate-300 p-2" value={note} maxLength={500} onChange={event => setNote(event.target.value)} disabled={busy} placeholder="Facts only. What should the next person know?" /></label>
        <button disabled={busy} className="min-h-11 rounded-lg bg-[#2e1252] px-4 py-2 font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Save"}</button>
      </form>
    </details>}

    {canRecord && <details className="mt-1">
      <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-purple-900">No response?</summary>
      <div className="grid gap-2 border-t border-purple-100 pt-3 text-sm">
        <p>After three call attempts over about 72 hours with no conversation, you can close this as No response. The Follow-Up Lead reviews it and the person stays on the board.</p>
        {!noResponse.ready && <p className="text-slate-600">{noResponse.reason}</p>}
        <button type="button" className={button} disabled={busy || !noResponse.ready} onClick={() => {
          const payload = { p_followup: plan.id, p_note: note.trim() || null };
          void run("close" + JSON.stringify(payload), id => supabase.rpc("newcomer_close_no_response", { p_request: id, ...payload }), "Closed as No response. The Follow-Up Lead will review it.");
        }}>Close as No response</button>
      </div>
    </details>}

    {lead && open && <details className="mt-1">
      <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-purple-900">{plan.owner_id ? "Change follow-up person" : "Assign a follow-up person"}</summary>
      <div className="grid gap-2 border-t border-purple-100 pt-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <label>Follow-up person<select className={field} value={assignee} onChange={event => setAssignee(event.target.value)} disabled={busy}>
          <option value="">Choose a team member</option>
          {workers.map(worker => <option key={worker.user_id} value={worker.user_id}>{worker.full_name}</option>)}
        </select></label>
        <button type="button" className={button} disabled={busy || !assignee || assignee === plan.owner_id} onClick={() => {
          const payload = { p_followup: plan.id, p_owner: assignee, p_version: plan.version };
          void run("assign" + JSON.stringify(payload), id => supabase.rpc("newcomer_assign", { p_request: id, ...payload }), "Follow-up person saved.");
        }}>Save</button>
      </div>
    </details>}

    {lead && plan.status === "no_response" && <div className="mt-3 grid gap-2 rounded-xl bg-red-50/60 p-3 text-sm">
      <p className="font-semibold">{plan.review_state === "awaiting" ? "Needs your review" : "Reviewed and kept closed"}</p>
      <label>Review note (optional)<input className={field} value={note} maxLength={500} onChange={event => setNote(event.target.value)} disabled={busy} /></label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={busy} onClick={() => {
          const payload = { p_followup: plan.id, p_decision: "reopen", p_note: note.trim() || null, p_version: plan.version };
          void run("review" + JSON.stringify(payload), id => supabase.rpc("newcomer_review", { p_request: id, ...payload }), "Reopened with fresh due dates.");
        }}>Reopen follow-up</button>
        {plan.review_state === "awaiting" && <button type="button" className={button} disabled={busy} onClick={() => {
          const payload = { p_followup: plan.id, p_decision: "keep_closed", p_note: note.trim() || null, p_version: plan.version };
          void run("review" + JSON.stringify(payload), id => supabase.rpc("newcomer_review", { p_request: id, ...payload }), "Review saved. The plan stays closed and visible.");
        }}>Keep closed</button>}
      </div>
    </div>}

    <p role="status" className="mt-2 text-sm">{message}</p>
    <button type="button" onClick={() => void toggleHistory()} className="min-h-11 text-sm font-semibold text-purple-900 underline">
      {historyOpen ? "Hide history" : "View follow-up history"}
    </button>
    {historyOpen && <div className="mt-2 rounded-xl bg-purple-50 p-4 text-sm">
      {historyError ? <p role="alert">History could not load. Close and reopen to retry.</p> : history === null ? <p role="status">Loading history…</p> :
        history.length === 0 ? <p>Nothing has been recorded yet.</p> :
        <ol className="space-y-3">{history.map(item => <li key={item.id} className="border-b border-purple-100 pb-3 last:border-0 last:pb-0">
          <p className="font-semibold">{item.step && item.outcome ? `${stepLabels[item.step]}: ${outcomeLabels[item.outcome]} (${item.entry === "attempt" ? "attempt" : "contact"})` : entryLabels[item.entry] ?? item.entry}</p>
          <p className="text-slate-600">{wat(item.occurred_at)} · by {name(item.actor_id)}</p>
          {item.owner_id && <p>Now with {name(item.owner_id)}</p>}
          {item.note && <p className="whitespace-pre-wrap">{item.note}</p>}
        </li>)}</ol>}
      <p className="mt-3 text-xs text-slate-600">History is kept as recorded and cannot be edited. Keep notes factual and respectful.</p>
    </div>}
  </article>;
}
