"use client";

import PulseHint from "./PulseHint";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import { boardLanes, filterFollowups, followupLane, ministryToday, type FollowupSource } from "@/lib/followup/board";
import { linkRejection } from "@/lib/followup/directory";
import OutreachFollowupCard, { type OutreachFollowup, type OutreachWorker } from "./OutreachFollowupCard";
import NewcomerFollowupCard from "./NewcomerFollowupCard";
import NewcomerReview from "./NewcomerReview";
import PeopleIntake from "./PeopleIntake";
import NewcomerAttention from "./NewcomerAttention";
import FollowupLeadRole from "./FollowupLeadRole";
import { isActive, ministryDate, planDueAt, type NewcomerPlan } from "@/lib/followup/newcomer";

import ProgramDirectory, { type ChosenContact } from "./ProgramDirectory";
import { TIME_LABEL } from "@/lib/pulse/labels";

const fields = "id,full_name,phone,address,followup_date,assigned_to,completed_at,closure_outcome";
const requestFields = "id,full_name,phone,followup_date,assigned_to,completed_at,closure_outcome,kind";
const field = "mt-1 block min-h-11 w-full rounded-lg border border-pulse-200 bg-white p-2";
export default function FollowupBoard() {
  const params = useSearchParams();
  const [selected, setSelected] = useState<{ contact: ChosenContact; selection: number } | null>(null);
  const [items, setItems] = useState<OutreachFollowup[]>([]);
  const [newcomers, setNewcomers] = useState<NewcomerPlan[]>([]);
  const [newcomerProblem, setNewcomerProblem] = useState("");
  const [lead, setLead] = useState(false);
  const [notice, setNotice] = useState("");
  const [workers, setWorkers] = useState<OutreachWorker[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [pastor, setPastor] = useState(false);
  const [search, setSearch] = useState("");
  const [source, setSource] = useState<"all" | FollowupSource>(() => params.get("source") === "absentee" ? "absentee" : "all");
  const [assignment, setAssignment] = useState<"all" | "mine" | "unassigned">("all");
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState<{ id: string; signature: string } | null>(null);
  const [today, setToday] = useState(ministryToday);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(ministryToday()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [identity, access, team, outreach, requests, closedOutreach, closedRequests, newcomerRows, newcomerAccess] = await Promise.all([
          supabase.auth.getUser(), supabase.rpc("staff_workspace"),
          supabase.from("outreach_workers").select("user_id,full_name").in("team_access",["followup","both"]).order("full_name"),
          supabase.from("outreach_contacts").select(fields).not("followup_date", "is", null).is("completed_at", null).order("followup_date").limit(500),
          supabase.from("ministry_followup_requests").select(requestFields).is("completed_at", null).order("followup_date").limit(500),
          supabase.from("outreach_contacts").select(fields).not("completed_at", "is", null).order("completed_at", { ascending: false }).limit(100),
          supabase.from("ministry_followup_requests").select(requestFields).not("completed_at", "is", null).order("completed_at", { ascending: false }).limit(100),
          supabase.rpc("newcomer_followup_board"), supabase.rpc("newcomer_access"),
        ]);
        if (!active) return;
        if (identity.error || !identity.data.user || access.error || !["pastor", "followup"].includes(access.data) || team.error || outreach.error || requests.error || closedOutreach.error || closedRequests.error) {
          setError("The follow-up board could not load. Check access and setup, then retry.");
          setItems([]); return;
        }
        setUserId(identity.data.user.id); setPastor(access.data === "pastor");
        // A My next action link opens the board on the follow-ups assigned to this person.
        if (revision === 0 && new URLSearchParams(window.location.search).get("assigned") === "mine") setAssignment("mine");
        setWorkers(team.data ?? []);
        setItems([...[...(outreach.data ?? []), ...(closedOutreach.data ?? [])].map(item => ({ ...item, source: "outreach" as const })),
          ...[...(requests.data ?? []), ...(closedRequests.data ?? [])].map(({ kind, ...item }) => ({ ...item, address: null, source: kind as "visitor" | "ministry" | "absentee" }))]);
        // Newcomer plans load separately so the rest of the board still works if they cannot.
        setNewcomers(newcomerRows.error ? [] : (newcomerRows.data ?? []) as NewcomerPlan[]);
        setLead(!newcomerAccess.error && newcomerAccess.data?.lead === true);
        setNewcomerProblem(newcomerRows.error && newcomerRows.error.code !== "PGRST202" ? "Newcomer follow-ups could not load. Refresh the board to retry." : "");
        setError("");
      } catch { if (active) { setItems([]); setError("The follow-up board could not load. Retry when connected."); } }
      finally { if (active) setLoading(false); }
    }
    void load(); return () => { active = false; };
  }, [revision]);
  function refresh() { setLoading(true); setRevision(value => value + 1); }
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || loading || error) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const payload = {
      p_name: String(data.get("name") ?? "").trim(), p_phone: String(data.get("phone") ?? "").trim() || null,
      p_kind: "ministry", p_due: String(data.get("due")),
      p_worker: pastor ? String(data.get("worker") ?? "") || null : userId,
      p_permission: data.has("permission"),
      ...(selected?.contact.importKey ? { p_directory_key: selected.contact.importKey } : {}),
    };
    const signature = JSON.stringify(payload);
    if (attempt && attempt.signature !== signature) { setMessage("Previous save unverified. Retry the same details or reload before changing them."); return; }
    const request = attempt ?? { id: crypto.randomUUID(), signature };
    setAttempt(request); setSaving(true); setMessage("");
    try {
      const result = await supabase.rpc("create_ministry_followup", { p_id: request.id, ...payload });
      if (result.error) {
        if (result.status >= 400 && result.status < 500 && ![408, 409, 429].includes(result.status)) setAttempt(null);
        const rejection = linkRejection(result.error.code);
        if (rejection) refresh();
        setMessage(rejection ?? "Save not confirmed. Check permission, date and worker, then retry."); return;
      }
      setAttempt(null); form.reset(); setSelected(null); setMessage("Follow-up created."); refresh();
    } catch { setMessage("Save unverified. Retry the same details before changing them."); }
    finally { setSaving(false); }
  }
  function chooseContact(contact: ChosenContact) {
    if (saving) return;
    // Every choice remounts the form, so permission must be confirmed again for this person.
    setSelected(previous => ({ contact, selection: (previous?.selection ?? 0) + 1 }));
    setMessage(attempt ? "The previous save was not confirmed. Check the board before entering it again." : "");
    setAttempt(null);
    document.getElementById("followup-create")?.scrollIntoView({ behavior: "smooth" });
  }
  const now = new Date();
  const newcomerItems = newcomers.map(plan => {
    // The soonest open checkpoint or next step decides the lane.
    const due = planDueAt(plan);
    const when = due ?? plan.closed_at ?? plan.registered_at;
    return { id: plan.id, full_name: plan.full_name, phone: null, address: null, source: "newcomer" as const,
      followup_date: ministryDate(new Date(when)), due_at: due, assigned_to: plan.owner_id,
      // No response closures stay visible in Closed; the Lead's attention list flags those awaiting review.
      completed_at: isActive(plan) ? null : plan.closed_at,
      closure_outcome: plan.status === "no_response" ? "no_response" as const : plan.status === "completed" || plan.status === "handed_on" ? "completed" as const : null };
  });
  const plans = new Map(newcomers.map(plan => [plan.id, plan]));
  const visible = filterFollowups([...items, ...newcomerItems], { search, source, assignment, userId });
  return <section data-h-tutorial={!loading && !error && userId ? "Follow-up" : undefined} className="space-y-6 text-slate-950">
    <header className="rounded-2xl bg-pulse-900 p-6 text-white">
      <div className="flex min-w-0 items-center gap-1">
        <h1 className="font-serif text-3xl">Follow-up</h1>
        <PulseHint label="Follow-up">Open the assigned person and record the outcome. Set a next step if another contact is needed.</PulseHint>
      </div>
      <p className="mt-2 text-sm text-pulse-100">See who needs a conversation, who is responsible, and the next contact date.</p>
    </header>
    {lead && !error && <NewcomerReview outgoing refreshKey={revision} onSaved={refresh} />}
    {pastor ? <details className="rounded-2xl border bg-white p-4">
      <summary data-h-task="newcomer" data-h-step="Open to register a newcomer. Check for an existing entry first." className="min-h-11 cursor-pointer py-2 font-semibold">Register a newcomer</summary>
      <PeopleIntake newcomerOnly onSaved={refresh} />
    </details> : <p>For a new visitor, ask Attendance to register a newcomer.</p>}
    {lead && <NewcomerAttention compact refreshKey={revision} />}
    {pastor && <FollowupLeadRole workers={workers} />}
    {pastor && <ProgramDirectory onChoose={chooseContact} refreshKey={revision} />}
    <form id="followup-create" key={selected ? `selection-${selected.selection}` : "blank"} onSubmit={create} className="rounded-2xl border border-pulse-100 bg-white p-5">
      <fieldset disabled={saving || loading || !!error} className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-lg font-semibold">General ministry follow-up</legend>
        {selected?.contact.importKey && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-pulse-50 p-3 text-sm sm:col-span-2">
          <p>Linked to a program directory contact. Remove the link to change the name.</p>
          <button type="button" onClick={() => chooseContact({ ...selected.contact, importKey: null })} className="min-h-11 rounded-lg border border-pulse-200 bg-white px-4">Remove link</button>
        </div>}
        <label>Full name<input data-h-step="Check the name and confirm permission before recording contact information." name="name" defaultValue={selected?.contact.name ?? ""} readOnly={!!selected?.contact.importKey} className={`${field} read-only:bg-slate-100`} required maxLength={160} /></label>
        <p className="self-center text-sm">For a ministry request only. New visitors need newcomer registration.</p>
        <label>Phone (optional)<input name="phone" defaultValue={selected?.contact.phone ?? ""} type="tel" maxLength={80} className={field} /></label>
        <label>Next contact date<input name="due" type="date" min={today} required className={field} /></label>
        {pastor && <label>Follow-up worker<select name="worker" className={field}><option value="">Unassigned</option>{workers.map(worker => <option key={worker.user_id} value={worker.user_id}>{worker.full_name}</option>)}</select></label>}
        <label className="flex items-center gap-2 sm:col-span-2"><input name="permission" type="checkbox" required /> This person agreed to follow-up and to share these details.</label>
        <button className="min-h-11 rounded-lg bg-pulse-900 px-4 py-2 font-semibold text-white disabled:opacity-50">{saving ? "Saving…" : "Add follow-up"}</button>
      </fieldset>
      <p role="status" className="mt-3 text-sm">{message}</p>
    </form>
    <div className="grid gap-3 rounded-2xl bg-white p-5 sm:grid-cols-3">
      <label>Find a person<input data-h-step="Search by name first. Check the source so you open the right record." type="search" value={search} onChange={event => setSearch(event.target.value)} className={field} /></label>
      <label>Source<select value={source} onChange={event => setSource(event.target.value as typeof source)} className={field}><option value="all">All sources</option><option value="newcomer">Newcomers</option><option value="visitor">Visitors (older form)</option><option value="ministry">Ministry interest</option><option value="outreach">Outreach</option><option value="absentee">Member absences</option></select></label>
      <label>Assignment<select data-h-task="assigned" data-h-step="Choose Assigned to me to see your follow-ups. Check which conversations are due first." value={assignment} onChange={event => setAssignment(event.target.value as typeof assignment)} className={field}><option value="all">All visible</option><option value="mine">Assigned to me</option>{(pastor || lead) && <option value="unassigned">Unassigned</option>}</select></label>
      <p className="text-sm text-slate-600 sm:col-span-3">Dates are {TIME_LABEL}. You see only records you can access: up to 500 open and 100 recently closed per source. Search and counts cover these only.</p>
      <button data-h-step="After saving, refresh to check the new status and next contact date. Check before saving again." type="button" disabled={loading} onClick={refresh} className="min-h-11 rounded-lg border border-pulse-200 px-4 disabled:opacity-50">{loading ? "Loading…" : "Refresh board"}</button>
    </div>
    {notice && <p role="status" className="rounded-xl bg-green-50 p-4 text-green-900">{notice}</p>}
    {newcomerProblem && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-amber-900">{newcomerProblem}</p>}
    {error ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-900">{error}</p> : loading ? <p role="status">Loading follow-ups…</p> :
      <div className="grid items-start gap-4 xl:grid-cols-2">{boardLanes.map(lane => {
        const contacts = visible.filter(item => followupLane(item, today, now) === lane.id);
        return <section key={lane.id} aria-label={lane.label} className="rounded-2xl border border-pulse-100 bg-pulse-50/60 p-3 sm:p-4">
          <h2 data-h-step="Open the matching record. Log what happened. If nobody answered, record an attempt and arrange the next step." className="mb-4 text-lg font-semibold">{lane.label} <span className="rounded-full bg-white px-2 py-1 text-sm">{contacts.length}</span></h2>
          {!contacts.length && <p className="p-3 text-sm text-slate-600">No matching follow-ups.</p>}
          <div className="space-y-3">{contacts.map(contact => <div key={`${contact.source}:${contact.id}`}>
            <p className="mb-1 px-2 text-xs font-semibold uppercase tracking-wide text-pulse-800">{contact.source === "newcomer" ? "Newcomer" : contact.source === "visitor" ? "Visitor" : contact.source === "ministry" ? "Ministry interest" : contact.source === "absentee" ? "Member absence" : "Outreach"}</p>
            {contact.source === "newcomer" ? <NewcomerFollowupCard plan={plans.get(contact.id)!} workers={workers} userId={userId} lead={lead} onSaved={text => { setNotice(text); refresh(); }} now={now} />
              : <OutreachFollowupCard compact contact={contact as OutreachFollowup} workers={workers} onSaved={refresh} />}
          </div>)}</div>
        </section>;
      })}</div>}
  </section>;
}
