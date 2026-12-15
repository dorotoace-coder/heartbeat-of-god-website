"use client";

import { useRef, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import {
  addDays, attemptLabels, checkpointState, contactsFor, contactLabels, handoffLabels, isActive, kindLabels, ministryDate,
  NEXT_DETAIL_MAX, NEXT_DUE_MAX_DAYS, nextActionLabels, nextStepLabel, nextStepProblem, newcomerRejection, noResponseReady,
  outcomeLabels, stepLabels, stepWindows, wat, type HandoffReason, type NewcomerPlan, type NextAction, type Outcome, type Step,
} from "@/lib/followup/newcomer";
import type { OutreachWorker } from "./OutreachFollowupCard";
import { TIME_LABEL } from "@/lib/pulse/labels";

type HistoryEntry = { id: string; entry: string; step: Step | null; outcome: Outcome | null; note: string | null; owner_id: string | null;
  next_action: NextAction | null; next_due_at: string | null; handoff_reason: HandoffReason | null; actor_id: string; occurred_at: string };
type NextStep = { action: NextAction | ""; detail: string; due: string };
const entryLabels: Record<string, string> = {
  created: "Newcomer registered", assigned: "Follow-up worker assigned", duplicate_linked: "Registered again, linked to this plan",
  permission_recorded: "Contact permission recorded", closed_no_response: "Closed as no response", reopened: "Reopened by the follow-up lead",
  kept_closed: "Lead reviewed: kept closed",
};
function historyTitle(item: HistoryEntry) {
  if (item.step && item.outcome) return `${stepLabels[item.step]}: ${outcomeLabels[item.outcome]} (${item.entry === "attempt" ? "attempt" : "contact"})`;
  const step = item.next_action ? nextActionLabels[item.next_action] : "";
  if (item.entry === "next_step_set") return `Next step set: ${step}, due ${wat(item.next_due_at!)}`;
  if (item.entry === "next_step_replaced") return `Next step replaced: ${step} (was due ${wat(item.next_due_at!)})`;
  if (item.entry === "next_step_done") return `Next step done: ${step}`;
  if (item.entry === "handed_on" && item.handoff_reason) return `Handed on: ${handoffLabels[item.handoff_reason]}`;
  return entryLabels[item.entry] ?? item.entry;
}

/** Next step choice, optional detail and due date (23:59 Lagos time on that date). */
function NextStepFields({ value, onChange, disabled, optional = false, min, max }: {
  value: NextStep; onChange: (value: NextStep) => void; disabled: boolean; optional?: boolean; min: string; max: string;
}) {
  return <div className="grid gap-3 sm:grid-cols-2">
    <label className="sm:col-span-2">Next step{optional && <span className="font-normal text-slate-600"> (optional)</span>}
      <select className={field} value={value.action} onChange={event => onChange({ ...value, action: event.target.value as NextAction | "" })} disabled={disabled}>
        <option value="">{optional ? "No next step yet" : "Choose a next step"}</option>
        {(Object.keys(nextActionLabels) as NextAction[]).map(key => <option key={key} value={key}>{nextActionLabels[key]}</option>)}
      </select></label>
    {value.action && <>
      <label>Detail {value.action === "other" ? "" : <span className="font-normal text-slate-600">(optional)</span>}
        <input className={field} value={value.detail} maxLength={NEXT_DETAIL_MAX} onChange={event => onChange({ ...value, detail: event.target.value })} disabled={disabled} placeholder="Short and factual" /></label>
      <label>Due date <span className="font-normal text-slate-600">(end of day, {TIME_LABEL})</span>
        <input type="date" className={field} value={value.due} min={min} max={max} onChange={event => onChange({ ...value, due: event.target.value })} disabled={disabled} /></label>
    </>}
  </div>;
}
const field = "mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white p-2";
const button = "min-h-11 rounded-lg border border-pulse-200 bg-white px-4 font-semibold text-pulse-950 disabled:opacity-50";
const stateText = { done: "Done", overdue: "Overdue", today: "Due today", upcoming: "Upcoming" } as const;
const stateStyle = { done: "bg-green-50 text-green-900", overdue: "bg-red-50 text-red-900", today: "bg-amber-50 text-amber-900", upcoming: "bg-slate-100 text-slate-800" } as const;

/** One newcomer's plan: three checkpoints, the follow-up person, attempts and contacts. */
export default function NewcomerFollowupCard({ plan, workers, userId, lead, onSaved, now = new Date() }: {
  plan: NewcomerPlan; workers: OutreachWorker[]; userId: string | null; lead: boolean; onSaved: (message: string) => void; now?: Date;
}) {
  const open = plan.status === "open";
  const active = isActive(plan);
  const owner = !!userId && plan.owner_id === userId;
  const canRecord = open && (owner || lead);
  const canAct = active && (owner || lead);
  const today = ministryDate(now), latest = addDays(today, NEXT_DUE_MAX_DAYS);
  const blankNext = (): NextStep => ({ action: "", detail: "", due: addDays(today, 7) });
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
  const [logNext, setLogNext] = useState<NextStep>(blankNext);
  const [setNext, setSetNext] = useState<NextStep>(blankNext);
  const [following, setFollowing] = useState<NextStep>(blankNext);
  const [outcomeNote, setOutcomeNote] = useState("");
  const [reason, setReason] = useState<HandoffReason | "">("");
  const [receivers, setReceivers] = useState<{ account: string; label: string; destination: string }[] | null>(null);
  const [recipient, setRecipient] = useState("");
  const [permission, setPermission] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const referring = reason === "foundation_school" || reason === "department";
  async function loadReceivers() {
    setLoadFailed(false);
    try {
      const result = await supabase.rpc("newcomer_referral_options");
      if (result.error) throw result.error;
      setReceivers(result.data ?? []);
    } catch { setLoadFailed(true); }
  }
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
      setLogNext(blankNext()); setSetNext(blankNext()); setFollowing(blankNext()); setOutcomeNote(""); setReason(""); setRecipient(""); setPermission(false);
      setMessage(done); onSaved(`${plan.full_name}: ${done}`);
    } catch { setMessage("Save unverified. Retry the same details before changing them."); }
    finally { setBusy(false); }
  }
  function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!outcome) { setMessage("Choose what happened."); return; }
    const problem = logNext.action ? nextStepProblem(logNext, now) : null;
    if (problem) { setMessage(problem); return; }
    const payload = { p_followup: plan.id, p_step: step, p_outcome: outcome, p_note: note.trim() || null, ...nextPayload(logNext) };
    void run(JSON.stringify(payload), id => supabase.rpc("newcomer_record", { p_request: id, ...payload }),
      outcomeLabels[outcome] + (outcome in attemptLabels ? " saved as an attempt." : " saved. Checkpoint complete.") + (logNext.action ? " Next step set." : ""));
  }
  function nextPayload(value: NextStep) {
    return value.action ? { p_next_action: value.action, p_next_detail: value.detail.trim() || null, p_next_due: value.due } : {};
  }
  function saveNextStep(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = nextStepProblem(setNext, now);
    if (problem) { setMessage(problem); return; }
    const payload = { p_followup: plan.id, p_action: setNext.action, p_detail: setNext.detail.trim() || null, p_due: setNext.due };
    void run("next" + JSON.stringify(payload), id => supabase.rpc("newcomer_set_next_step", { p_request: id, ...payload }),
      plan.next_action ? "Next step replaced. The earlier one stays in the history." : "Next step saved.");
  }
  function finishNextStep(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!outcomeNote.trim()) { setMessage("Write what happened."); return; }
    const problem = following.action ? nextStepProblem(following, now) : null;
    if (problem) { setMessage(problem); return; }
    const payload = { p_followup: plan.id, p_note: outcomeNote.trim(), ...nextPayload(following) };
    void run("done" + JSON.stringify(payload), id => supabase.rpc("newcomer_next_step_done", { p_request: id, ...payload }),
      following.action ? "Next step done. The following one is set." : plan.status === "next_step" ? "Next step done. Follow-up complete." : "Next step done.");
  }
  async function toggleHistory() {
    if (historyOpen) { setHistoryOpen(false); return; }
    setHistoryOpen(true); setHistoryError(false);
    if (history) return;
    const result = await supabase.from("newcomer_followup_events").select("id,entry,step,outcome,note,owner_id,next_action,next_due_at,handoff_reason,actor_id,occurred_at")
      .eq("followup_id", plan.id).order("occurred_at", { ascending: false }).limit(100);
    setHistoryError(!!result.error);
    if (!result.error) setHistory(result.data as HistoryEntry[]);
  }

  const nextState = plan.next_due_at ? checkpointState({ due_at: plan.next_due_at, completed_at: null }, now) : null;
  const badge = plan.status === "open" ? ["Open", "bg-amber-50 text-amber-900"] : plan.status === "next_step" ? ["Next step", "bg-pulse-50 text-pulse-900"]
    : plan.status === "completed" ? ["Follow-up complete", "bg-green-50 text-green-900"]
    : plan.status === "handed_on" ? [`Handed on · ${plan.handoff_reason ? handoffLabels[plan.handoff_reason] : ""}`, "bg-green-50 text-green-900"]
    : plan.review_state === "awaiting" ? ["No response · Lead review", "bg-red-50 text-red-900"] : ["No response · reviewed", "bg-slate-100 text-slate-800"];
  return <article aria-label={`Newcomer ${plan.full_name}`} className="rounded-2xl border border-pulse-100 bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h4 className="break-words font-semibold text-pulse-900">{plan.full_name}</h4>
        <p className="text-sm text-slate-600">{kindLabels[plan.kind]} · {ownerName ? `Follow-up worker: ${ownerName}` : "No follow-up worker yet"}</p>
      </div>
      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${badge[1]}`}>{badge[0]}</span>
    </div>
    {active && plan.phone && <a href={`tel:${plan.phone.replace(/[^0-9+]/g, "")}`} className="mt-2 inline-flex min-h-11 items-center break-all text-sm text-pulse-900 underline">{plan.phone}</a>}
    <ol className="mt-3 space-y-2" aria-label="Checkpoints">
      {plan.checkpoints.map(item => {
        const state = checkpointState(item, now);
        return <li key={item.step} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-pulse-25 px-3 py-2 text-sm">
          <span><span className="font-semibold">{stepLabels[item.step]}</span> <span className="text-slate-600">{stepWindows[item.step]}</span><br />
            <span className="text-slate-600">{item.completed_at ? `Done ${wat(item.completed_at)}` : `Due ${wat(item.due_at)}`}{item.attempts ? ` · ${item.attempts} ${item.attempts === 1 ? "attempt" : "attempts"}` : ""}</span></span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${active || state === "done" ? stateStyle[state] : stateStyle.upcoming}`}>{active || state === "done" ? stateText[state] : "Closed"}</span>
        </li>;
      })}
    </ol>
    {active && (plan.next_action && plan.next_due_at && nextState ? <div aria-label="Next step" className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-pulse-100 px-3 py-2 text-sm">
      <span className="min-w-0 break-words"><span className="font-semibold">Next step:</span> {nextStepLabel(plan)}<br />
        <span className="text-slate-600">Due {wat(plan.next_due_at)}</span></span>
      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${stateStyle[nextState]}`}>{stateText[nextState]}</span>
    </div> : plan.status === "next_step" && <p className="mt-2 rounded-xl bg-pulse-50 px-3 py-2 text-sm">All three checkpoints are complete. Set the next step{lead ? ", or close it as handed on" : ""}.</p>)}
    {plan.linked_registrations > 0 && <p className="mt-2 text-sm text-slate-600">Registered again {plan.linked_registrations === 1 ? "once" : `${plan.linked_registrations} times`}; those entries are linked to this plan.</p>}

    {canRecord && <details className="mt-3">
      <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-pulse-900">Log an attempt or contact</summary>
      <form onSubmit={record} className="mt-2 grid gap-3 border-t border-pulse-100 pt-3">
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
        <NextStepFields optional value={logNext} onChange={setLogNext} disabled={busy} min={today} max={latest} />
        {logNext.action && plan.next_action && <p className="text-sm text-slate-600">This replaces the current next step. The earlier one stays in the history.</p>}
        <button disabled={busy} className="min-h-11 rounded-lg bg-pulse-900 px-4 py-2 font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Save"}</button>
      </form>
    </details>}

    {canAct && <details className="mt-1">
      <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-pulse-900">{plan.next_action ? "Change next step" : "Set next step"}</summary>
      <form onSubmit={saveNextStep} className="mt-2 grid gap-3 border-t border-pulse-100 pt-3">
        <NextStepFields value={setNext} onChange={setSetNext} disabled={busy} min={today} max={latest} />
        {plan.next_action && <p className="text-sm text-slate-600">One next step at a time. Saving replaces the current one; the earlier one stays in the history.</p>}
        <button disabled={busy} className="min-h-11 rounded-lg bg-pulse-900 px-4 py-2 font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Save next step"}</button>
      </form>
    </details>}

    {canAct && plan.next_action && <details className="mt-1">
      <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-pulse-900">Mark next step done</summary>
      <form onSubmit={finishNextStep} className="mt-2 grid gap-3 border-t border-pulse-100 pt-3">
        <label>What happened<textarea className="block min-h-20 w-full rounded-lg border border-slate-300 p-2" value={outcomeNote} maxLength={500} onChange={event => setOutcomeNote(event.target.value)} disabled={busy} placeholder="Facts only, for example: came to Sunday service." /></label>
        <NextStepFields optional value={following} onChange={setFollowing} disabled={busy} min={today} max={latest} />
        {!following.action && plan.status === "next_step" && <p className="text-sm text-slate-600">With no next step after this one, the follow-up is complete.</p>}
        <button disabled={busy} className="min-h-11 rounded-lg bg-pulse-900 px-4 py-2 font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Mark done"}</button>
      </form>
    </details>}

    {canRecord && <details className="mt-1">
      <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-pulse-900">No response?</summary>
      <div className="grid gap-2 border-t border-pulse-100 pt-3 text-sm">
        <p>After three call attempts over about 72 hours with no conversation, you can close it as no response. The follow-up lead reviews it, and the person stays on the board.</p>
        {!noResponse.ready && <p className="text-slate-600">{noResponse.reason}</p>}
        <button type="button" className={button} disabled={busy || !noResponse.ready} onClick={() => {
          const payload = { p_followup: plan.id, p_note: note.trim() || null };
          void run("close" + JSON.stringify(payload), id => supabase.rpc("newcomer_close_no_response", { p_request: id, ...payload }), "Closed as no response. The follow-up lead will review it.");
        }}>Close as no response</button>
      </div>
    </details>}

    {lead && plan.status === "next_step" && <details className="mt-1">
      <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-pulse-900">Refer or close follow-up</summary>
      <div className="grid gap-2 border-t border-pulse-100 pt-3 text-sm">
        <fieldset disabled={busy} className="grid gap-1">
          <legend className="font-semibold">Choose the next step</legend>
          {(Object.keys(handoffLabels) as HandoffReason[]).map(value => <label key={value} className="flex min-h-11 items-center gap-2">
            <input type="radio" name={`handoff-${plan.id}`} value={value} checked={reason === value} onChange={() => {
              setReason(value); setRecipient(""); setPermission(false);
              if (!receivers && (value === "foundation_school" || value === "department")) void loadReceivers();
            }} />{handoffLabels[value]}</label>)}
          {referring && <>
            <label>Receiving teacher or department leader<select className={field} value={recipient}
              onChange={event => { setRecipient(event.target.value); setPermission(false); }}>
              <option value="">Choose by name</option>
              {receivers?.filter(r => r.destination === reason).map(r => <option value={r.account} key={r.account}>{r.label}</option>)}
            </select></label>
            {loadFailed && <button type="button" className={button} onClick={() => void loadReceivers()}>Retry loading recipients</button>}
            {receivers && !receivers.some(r => r.destination === reason) && <p>No eligible recipient yet. Ask the pastor to check assignments.</p>}
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" disabled={!recipient} checked={permission}
              onChange={event => setPermission(event.target.checked)} />They agreed to share their name with this recipient for this referral.</label>
            <p>Follow-up stays open until the recipient accepts in My next action. This does not enrol anyone.</p>
          </>}
        </fieldset>
        {referring ? <button type="button" className={button} disabled={busy || !permission || !recipient} onClick={() => {
          const payload = { p_followup: plan.id, p_destination: reason, p_recipient: recipient, p_version: plan.version, p_permission: permission };
          void run("refer" + JSON.stringify(payload), id => supabase.rpc("newcomer_refer", { p_request: id, ...payload }), "Referral awaiting acceptance.");
        }}>Send referral</button> : <button type="button" className={button} disabled={busy || !reason} onClick={() => {
          const payload = { p_followup: plan.id, p_reason: reason, p_note: null, p_version: plan.version };
          void run("handon" + JSON.stringify(payload), id => supabase.rpc("newcomer_hand_on", { p_request: id, ...payload }), "Follow-up closed.");
        }}>Close follow-up</button>}
      </div>
    </details>}

    {lead && active && <details className="mt-1">
      <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-pulse-900">{plan.owner_id ? "Change follow-up worker" : "Assign a follow-up worker"}</summary>
      <div className="grid gap-2 border-t border-pulse-100 pt-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <label>Follow-up worker<select className={field} value={assignee} onChange={event => setAssignee(event.target.value)} disabled={busy}>
          <option value="">Choose a worker</option>
          {workers.map(worker => <option key={worker.user_id} value={worker.user_id}>{worker.full_name}</option>)}
        </select></label>
        <button type="button" className={button} disabled={busy || !assignee || assignee === plan.owner_id} onClick={() => {
          const payload = { p_followup: plan.id, p_owner: assignee, p_version: plan.version };
          void run("assign" + JSON.stringify(payload), id => supabase.rpc("newcomer_assign", { p_request: id, ...payload }), "Follow-up worker saved.");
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
    <button type="button" onClick={() => void toggleHistory()} className="min-h-11 text-sm font-semibold text-pulse-900 underline">
      {historyOpen ? "Hide history" : "View follow-up history"}
    </button>
    {historyOpen && <div className="mt-2 rounded-xl bg-pulse-50 p-4 text-sm">
      {historyError ? <p role="alert">History could not load. Close and reopen to retry.</p> : history === null ? <p role="status">Loading history…</p> :
        history.length === 0 ? <p>Nothing has been recorded yet.</p> :
        <ol className="space-y-3">{history.map(item => <li key={item.id} className="border-b border-pulse-100 pb-3 last:border-0 last:pb-0">
          <p className="font-semibold">{historyTitle(item)}</p>
          <p className="text-slate-600">{wat(item.occurred_at)} · by {name(item.actor_id)}</p>
          {item.owner_id && <p>Now with {name(item.owner_id)}</p>}
          {item.note && <p className="whitespace-pre-wrap">{item.note}</p>}
        </li>)}</ol>}
      <p className="mt-3 text-xs text-slate-600">History is kept as recorded and cannot be edited. Keep notes factual and respectful.</p>
    </div>}
  </article>;
}
