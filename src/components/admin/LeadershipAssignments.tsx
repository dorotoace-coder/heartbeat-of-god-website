"use client";

import { offerHelp } from "@/lib/help/proactive";
import PulseHint from "./PulseHint";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";

type Person = {
  id: string; name: string; team: string | null; ambiguous: boolean; named: boolean;
  teams?: "none" | "followup" | "evangelism" | "both"; teacher: boolean; outreach: boolean; lead: boolean; pastor: boolean; available: boolean;
};
type Snapshot = {
  revision: string;
  people: Person[];
  departments: { id: string; name: string; head: string | null }[];
  routes: { worker: string; leader: string; department: string | null }[];
  classes: { id: string; title: string; date: string; teacher: string | null }[];
  welfare: string | null;
};
const tasks = {
  school: "Foundation School", department: "Department leaders",
  teams: "Follow-up & Evangelism", followup: "Follow-Up Lead", welfare: "Welfare Pastor",
};
type Task = keyof typeof tasks;
type Change = {
  p_action: "teams" | "teacher" | "outreach" | "class" | "lead" | "release" | "department" | "welfare";
  p_person: string | null;
  p_target?: string | null; p_date?: string; p_title?: string; p_workers?: string[];
};
type Save = (change: Change, description: string) => void;
const field = "mt-1 block w-full min-w-0 min-h-11 rounded-xl border border-pulse-200 bg-white p-2 text-slate-950";
const button = "min-h-11 rounded-xl bg-pulse-900 px-4 py-2 font-semibold text-white disabled:opacity-50";
const note = "text-sm leading-6 text-slate-700";
const link = "inline-flex min-h-11 items-center font-semibold text-pulse-900 underline";
const nameOf = (data: Snapshot, id: string | null) => id ? data.people.find(p => p.id === id)?.name ?? "Unavailable account" : "Unassigned";

function Names({ people, label, value, onChange }: {
  people: Person[]; label: string; value: string; onChange: (id: string) => void;
}) {
  return <div>
    <label>{label}<select data-h-step={`Choose the correct person for “${label}”. Check for similar names before saving.`} required className={field} value={value} onChange={e => onChange(e.target.value)}>
      <option value="">Choose a person</option>
      {people.map(p => <option key={p.id} value={p.id} disabled={p.ambiguous}>{p.name}{p.ambiguous && " · duplicate name"}</option>)}
    </select></label>
    {!people.length && <p className={note}>No eligible people yet. Check that each account has a confirmed sign-in and a name.</p>}
  </div>;
}

function Register({ data, save, teacher }: { data: Snapshot; save: Save; teacher: boolean }) {
  const [person, setPerson] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const date = String(new FormData(event.currentTarget).get("trained") ?? "");
    save(teacher ? { p_action: "teacher", p_person: person, p_date: date } : { p_action: "outreach", p_person: person },
      "Give " + nameOf(data, person) + (teacher ? " Foundation School teacher access? Training completed on " + date + "." : " follow-up worker access?"));
  }
  return <details className="border-t border-pulse-100" onToggle={event => {
    if (teacher && event.currentTarget.open && !data.people.some(p => p.available)) offerHelp("teacher");
  }}>
    <summary data-h-task={teacher ? "teacher" : undefined} data-h-step="Open this section to register an eligible person. Choose their confirmed account." className="min-h-11 cursor-pointer py-3 font-semibold">{teacher ? "Record a trained teacher" : "Add a follow-up worker"}</summary>
    <form onSubmit={submit} className="space-y-3">
      <div className="flex min-w-0 items-center gap-1">
        <p className={note}>Only people eligible for a new assignment appear here. Existing department access stays in place.</p>
        <PulseHint label="Missing name">{teacher
          ? "Check the confirmed login and profile name. Look for existing teachers under Assigned teacher. Media, Attendance, Treasury and outreach workers cannot be added here."
          : "Check the confirmed login and profile name. Look for existing workers under Follow-up worker before adding anyone."}</PulseHint>
      </div>
      <Names label={teacher ? "Trained teacher" : "New worker"} value={person} onChange={setPerson} people={data.people.filter(p => p.available)} />
      {teacher && <label className="block">Training completed<input data-h-step="Enter the date the teacher actually completed training." type="date" required name="trained" className={field} /></label>}
      <button data-h-step="Review the name before saving. Confirm only if you intend to grant access." className={button}>{teacher ? "Save teacher" : "Add worker"}</button>
    </form>
  </details>;
}

function School({ data, save }: { data: Snapshot; save: Save }) {
  const [teacher, setTeacher] = useState("");
  const [target, setTarget] = useState(data.classes.length ? "" : "new");
  const course = data.classes.find(c => c.id === target);
  const teachers = data.people.filter(p => p.teacher);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const title = String(fields.get("title") ?? "").trim();
    const date = String(fields.get("date") ?? "");
    if (!course && new Date(date + "T12:00:00Z").getUTCDay() !== 0) {
      window.alert("Choose a Sunday for the first class.");
      return;
    }
    save({ p_action: "class", p_person: teacher, ...(course ? { p_target: course.id } : { p_title: title, p_date: date }) },
      "Assign " + nameOf(data, teacher) + " to " + (course?.title ?? title) + " (" + (course?.date ?? date) + ")?" +
      (course?.teacher ? " This replaces " + nameOf(data, course.teacher) + "." : ""));
  }
  return <>
    {teachers.length ? <form onSubmit={submit} className="space-y-4">
      <label className="block">Class<select data-h-step="Choose an existing class or Create a class. For a new class enter its name and first Sunday." className={field} required value={target} onChange={e => setTarget(e.target.value)}>
        <option value="">Choose a class</option>
        {data.classes.map(c => <option key={c.id} value={c.id}>{c.title} · {c.date} · {nameOf(data, c.teacher)}</option>)}
        <option value="new">Create a class</option>
      </select></label>
      {target === "new" && <>
        <label className="block">Class name<input className={field} required name="title" maxLength={160} /></label>
        <label className="block">First Sunday<input className={field} required name="date" type="date" /></label>
      </>}
      <Names label="Assigned teacher" people={teachers} value={teacher} onChange={setTeacher} />
      <button data-h-step="Check the assigned teacher. Confirming a new teacher replaces the previous assignment." className={button} disabled={course?.teacher === teacher}>{target === "new" ? "Save class and teacher" : "Assign teacher"}</button>
    </form> : <p>Record a trained teacher first. Then you can create a class or assign an existing one.</p>}
    <Register teacher data={data} save={save} />
    <Link className={link} href="?view=school">Open school administration</Link>
  </>;
}

function Department({ data, save }: { data: Snapshot; save: Save }) {
  const [target, setTarget] = useState("");
  const [head, setHead] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const team = data.departments.find(d => d.id === target);
  const routes = new Map(data.routes.map(r => [r.worker, r]));
  const previous = data.routes.filter(r => r.department === target);
  const removed = previous.filter(r => !selected.includes(r.worker));
  const workers = data.people.filter(p => p.id !== head && p.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a,b) => Number(b.team === target) - Number(a.team === target));
  function choose(id: string) {
    setTarget(id);
    setSearch("");
    setHead(data.departments.find(d => d.id === id)?.head ?? "");
    setSelected(data.routes.filter(r => r.department === id).map(r => r.worker));
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!team) return;
    save({ p_action: "department", p_person: head, p_target: target, p_workers: selected },
      "Save " + nameOf(data, head) + " for " + team.name + "? This leader can manage absence notices for " + selected.length +
      " selected worker(s)." + (removed.length ? " Stop routing notices for " + removed.map(r => nameOf(data, r.worker)).join(", ") + "?" : ""));
  }
  return <form className="space-y-4" onSubmit={submit}>
    <label className="block">Department<select className={field} value={target} required onChange={e => choose(e.target.value)}>
      <option value="">Choose a department</option>
      {data.departments.map(d => <option key={d.id} value={d.id}>{d.name} · {nameOf(data,d.head)}</option>)}
    </select></label>
    {!data.departments.length && <p>No departments available yet.</p>}
    {team && <>
      <p>Current leader · {nameOf(data,team.head)}</p>
      <Names label="Department leader" people={data.people.filter(p => p.named)} value={head}
        onChange={id => { setHead(id); setSelected(ids => ids.filter(w => w !== id)); }} />
      <p className={note}>The leader can receive referrals and manage absence notices for the workers you select. This does not grant department workspace access.</p>
      {head && <fieldset className="min-w-0 space-y-2">
        <legend className="font-semibold">Workers reporting to this leader ({selected.length})</legend>
        <label className="block">Find a worker<input type="search" className={field} value={search} onChange={e => setSearch(e.target.value)} /></label>
        <div className="max-h-64 overflow-y-auto rounded-xl border border-pulse-100 p-2">
          {!workers.length && <p>No matching workers.</p>}
          {workers.map(p => {
            const route = routes.get(p.id);
            const other = route && route.department !== target;
            return <label key={p.id} className="flex min-h-11 items-center gap-3 px-2">
              <input type="checkbox" className="size-5 shrink-0" checked={selected.includes(p.id)}
                disabled={other || (p.ambiguous && !selected.includes(p.id))}
                onChange={e => setSelected(e.target.checked ? [...selected,p.id] : selected.filter(id => id !== p.id))} />
              <span>{p.name}{p.ambiguous ? " · duplicate name" : other ? " · already reports to " + nameOf(data,route.leader) : p.team === target ? " · on this team" : ""}</span>
            </label>;
          })}
        </div>
        {previous.filter(r => !data.people.some(p => p.id === r.worker) && selected.includes(r.worker)).map(r =>
          <button key={r.worker} type="button" className={link} onClick={() => setSelected(selected.filter(id => id !== r.worker))}>Unlink unavailable worker</button>)}
        <p className={note}>To move a worker, unlink them from their current team first. For individual assignments use <Link className="underline" href="?view=absences">Absences and cover</Link>.</p>
      </fieldset>}
      <div className="flex flex-wrap gap-3">
        <button className={button}>Save department leader</button>
        {team.head && <button type="button" className={link} onClick={() => save({p_action:"department",p_person:null,p_target:target,p_workers:[]},
          "Remove the leader for " + team.name + " and unlink all " + previous.length + " workers in this group?")}>Remove leader</button>}
      </div>
    </>}
  </form>;
}

const scopes = { none: "Neither", followup: "Follow-up only", evangelism: "Evangelism only", both: "Both workspaces" };
function Teams({ data, save }: { data: Snapshot; save: Save }) {
  const [person, setPerson] = useState("");
  const [choice, setChoice] = useState("");
  const worker = data.people.find(p => p.id === person);
  const current = worker?.teams ?? "none";
  return <>
    <Names label="Worker" people={data.people.filter(p => p.named)} value={person}
      onChange={id => { setPerson(id); setChoice(""); }} />
    <p className={note}>Evangelism records visits. Follow-up manages assigned conversations. Choose both only for workers serving on both teams.</p>
    {worker && <>
      <p>Current access · {scopes[current]}</p>
      <label>Workspace access<select className={field} data-h-task="team-access"
        data-h-step="Choose the department or departments this worker serves in. Review your choice before confirming."
        value={choice || current} onChange={e => setChoice(e.target.value)}>
        {Object.entries(scopes).map(([id,label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      <PulseHint label="Workspace access">Neither removes both department assignments. Other workspaces stay unchanged.</PulseHint>
      <button type="button" className={button} disabled={!choice || choice === current}
        onClick={() => save({p_action:"teams",p_person:person,p_title:choice},
          "Change access for " + worker.name + " to " + scopes[choice as keyof typeof scopes] + "?")}>Save workspace access</button>
    </>}
  </>;
}

function Followup({ data, save }: { data: Snapshot; save: Save }) {
  const [person, setPerson] = useState("");
  const worker = data.people.find(p => p.id === person);
  const leads = data.people.filter(p => p.lead);
  return <>
    <p>Current leads · {leads.map(p => p.name).join(", ") || "None assigned"}</p>
    <p className={note}>Leads assign newcomer follow-up, review overdue steps and close plans. Appointing another lead keeps existing leads in place.</p>
    <Names label="Follow-up worker" people={data.people.filter(p => p.outreach)} value={person} onChange={setPerson} />
    {worker && <button className={button} onClick={() => save({ p_action: worker.lead ? "release" : "lead", p_person: person },
      (worker.lead ? "Remove Follow-Up Lead access for " : "Appoint as Follow-Up Lead — ") + worker.name + "?")}>
      {worker.lead ? "Remove lead access" : "Appoint Follow-Up Lead"}</button>}
    <Register teacher={false} data={data} save={save} />
  </>;
}

function Welfare({ data, save }: { data: Snapshot; save: Save }) {
  const [person, setPerson] = useState("");
  return <>
    <p>Current Welfare Pastor · {nameOf(data,data.welfare)}</p>
    <p className={note}>This adds a responsibility to an active pastor’s own workspace. It gives no additional access to private records.</p>
    <Names label="Active pastor" people={data.people.filter(p => p.pastor)} value={person} onChange={setPerson} />
    <div className="flex flex-wrap gap-3">
      <button className={button} disabled={!person || person === data.welfare} onClick={() =>
        save({p_action:"welfare",p_person:person}, "Appoint " + nameOf(data,person) + " as Welfare Pastor?" +
        (data.welfare ? " This replaces " + nameOf(data,data.welfare) + "." : ""))}>Assign responsibility</button>
      {data.welfare && <button className={link} onClick={() => save({p_action:"welfare",p_person:null}, "Remove the current welfare responsibility?")}>Remove responsibility</button>}
    </div>
    <Link className={link} href="?view=pastorate">Manage pastoral roles</Link>
  </>;
}

const forms = { teams: Teams, school: School, department: Department, followup: Followup, welfare: Welfare };
export default function LeadershipAssignments() {
  const [task,setTask] = useState<Task>("school");
  const [data,setData] = useState<Snapshot | null>(null);
  const [busy,setBusy] = useState(false);
  const [reload,setReload] = useState(0);
  const [message,setMessage] = useState("");
  const [problem,setProblem] = useState("");
  useEffect(() => {
    let current = true;
    void Promise.resolve(supabase.rpc("leadership_state")).then(result => {
      if (!current) return;
      if (result.error || !result.data?.revision) throw new Error();
      setData(result.data);
    }).catch(() => { if (current) setProblem("Assignments could not load. Check your Lead Pastor access and connection."); });
    return () => { current = false; };
  }, [reload]);
  async function save(change: Change, description: string) {
    if (!data || busy || !window.confirm(description)) return;
    setBusy(true); setMessage(""); setProblem("");
    try {
      const result = await supabase.rpc("leadership_save", {p_revision:data.revision,...change});
      if (result.error || !result.data?.revision) {
        setProblem(result.error?.code === "HB091" ? "Transfer open follow-ups and remove any Follow-Up Lead assignment first." :
          result.error?.code === "40001" ? "Assignments changed. Reload before saving again." :
          "Could not save. Check eligibility, names, dates and current assignments.");
        return;
      }
      setData(result.data);
      const person = nameOf(data,change.p_person);
      const updates = {
        teams: "Workspace access saved for " + person + ".",
        teacher: person + " is now on the teacher list.",
        outreach: person + " is now on the follow-up team.",
        class: "Class assigned to " + person + ".",
        lead: person + " is now a Follow-Up Lead.",
        release: "Follow-Up Lead access removed for " + person + ".",
        welfare: change.p_person ? "Welfare Pastor assigned to " + person + "." : "Welfare responsibility removed.",
        department: change.p_person ? "Department leader saved. " + person + " has " + change.p_workers?.length + " linked workers." : "Department leader removed.",
      };
      setMessage(updates[change.p_action]);
    } catch { setProblem("Save could not be confirmed. Reload to check before retrying."); }
    finally { setBusy(false); }
  }
  const Form = forms[task];
  return <section className="mx-auto max-w-2xl space-y-4 text-slate-950">
    <div className="flex min-w-0 items-center gap-1">
      <h1 className="text-2xl font-semibold">Leadership &amp; Assignments</h1>
      <PulseHint label="Leadership and assignments">Choose the responsibility under Manage. For Foundation School, record a trained teacher before assigning a class.</PulseHint>
    </div>
    <label className="block">Manage<select data-h-step="Choose the responsibility you want to assign. The form changes with your selection." className={field} value={task} disabled={busy}
      onChange={e => { setTask(e.target.value as Task); setMessage(""); }}>
      {Object.entries(tasks).map(([id,label]) => <option key={id} value={id}>{label}</option>)}
    </select></label>
    <p role="status">{busy ? "Saving…" : message || (!problem && !data ? "Loading assignments…" : "")}</p>
    {problem && <div role="alert" className="text-red-900">{problem} <button className={link} disabled={busy}
      onClick={() => { setProblem(""); setData(null); setReload(n => n+1); }}>Reload assignments</button></div>}
    {data && <fieldset disabled={busy} className="min-w-0 space-y-4 rounded-2xl border border-pulse-100 bg-white/95 p-4 shadow-sm sm:p-6">
      <legend className="sr-only">{tasks[task]}</legend>
      <Form key={data.revision} data={data} save={save} />
    </fieldset>}
    <p className={note}>If two people share a name, ask them to add a distinguishing initial to their profile before assigning access.</p>
  </section>;
}
