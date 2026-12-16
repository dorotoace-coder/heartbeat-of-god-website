"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { stage, type Progress } from "@/lib/help/practice";
import PulseHint from "./PulseHint";

type Assignment = Progress & { department: string; name: string };
const lagos = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Africa/Lagos" });

export default function PracticeReport() {
  const [rows, setRows] = useState<Assignment[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, refresh] = useState(0);
  const [department, setDepartment] = useState("");
  const [remaining, setRemaining] = useState(false);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const {data,error} = await supabase.rpc("workspace_practice_report");
        if (error || !Array.isArray(data)) throw new Error();
        if (active) setRows(data);
      } catch { if (active) setFailed(true); }
    }
    void load();
    return () => { active = false; };
  }, [revision]);
  const group = (rows ?? []).filter(r => !department || r.department === department);
  const done = group.filter(r => r.completed_at).length;
  const visible = group.filter(r => !remaining || !r.completed_at);
  return <section className="mx-auto max-w-3xl space-y-4 rounded-2xl bg-white p-5 text-slate-950">
    <header className="flex flex-wrap items-center gap-2">
      <h1 className="text-2xl font-semibold">Worker training progress</h1>
      <PulseHint label="Worker training progress">Each row is one current workspace assignment. Completion means the worker passed practice and both assessment questions.</PulseHint>
      <button type="button" className="min-h-11 underline" onClick={() => { setRows(null); setFailed(false); refresh(n=>n+1); }}>Refresh progress</button>
    </header>
    {failed ? <p role="alert">Could not load progress. Check your Lead Pastor access and refresh.</p>
      : !rows ? <p role="status">Loading progress…</p>
      : !rows.length ? <p>No current worker assignments.</p>
      : <>
        <div className="flex flex-wrap items-center gap-4">
          <div><label htmlFor="practice-team">Department</label> <select id="practice-team" data-h-step="Choose a department to check progress for that team." className="min-h-11 rounded-lg border px-2" value={department} onChange={e=>setDepartment(e.target.value)}>
            <option value="">All departments</option>
            {[...new Set(rows.map(r=>r.department))].map(d=><option key={d}>{d}</option>)}
          </select></div>
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={remaining} onChange={e=>setRemaining(e.target.checked)} />Show unfinished only</label>
        </div>
        <p role="status">{done} of {group.length} workspace assignments completed</p>
        {!visible.length && <p>{group.length ? "Everyone in this group has finished." : "No current assignments for this department."}</p>}
        <ul className="divide-y">{visible.map((r,i) => <li key={i} className="flex flex-wrap justify-between gap-2 py-3">
          <div><strong className="break-words">{r.name}</strong><p>{r.department}</p></div>
          <div><strong>{stage(r)}</strong>
            {r.attempts > 0 && <p>Latest score {r.score}/2 · {r.attempts} {r.attempts===1?"attempt":"attempts"}</p>}
            {r.completed_at && <p>{lagos.format(new Date(r.completed_at))} (Lagos)</p>}
          </div>
        </li>)}</ul>
      </>}
  </section>;
}
