"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { OutreachWorker } from "./OutreachFollowupCard";

/** Pastor only: choose which follow-up team members hold the Follow-Up Lead role. No names are built in. */
export default function FollowupLeadRole({ workers }: { workers: OutreachWorker[] }) {
  const [leads, setLeads] = useState<Record<string, boolean> | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    void Promise.resolve(supabase.from("followup_leads").select("user_id,active")).then(result => {
      if (!current) return;
      if (result.error) { setLeads(null); setProblem(result.error.code === "42P01" || result.error.code === "PGRST205" ? "" : "Lead roles could not load. Reopen to retry."); return; }
      setLeads(Object.fromEntries((result.data ?? []).map(row => [row.user_id, row.active]))); setProblem("");
    }, () => { if (current) setProblem("Lead roles could not load. Reopen to retry."); });
    return () => { current = false; };
  }, [revision]);
  async function change(worker: OutreachWorker, active: boolean) {
    setBusy(worker.user_id); setProblem("");
    try {
      const result = await supabase.rpc("followup_lead_set", { p_user: worker.user_id, p_active: active });
      if (result.error) setProblem("The role was not saved. Check your access and retry.");
    } catch { setProblem("The role may not have saved. Retry when connected."); }
    finally { setBusy(null); setRevision(n => n + 1); }
  }
  if (!leads && !problem) return null;
  return <details className="rounded-2xl border border-purple-100 bg-white p-5">
    <summary className="min-h-11 cursor-pointer py-2 font-semibold">Follow-Up Lead role</summary>
    <p className="mt-2 text-sm text-slate-600">A Follow-Up Lead assigns each newcomer&apos;s follow-up person, sees overdue checkpoints and next steps, reviews No response closures and closes plans as Handed on. Choose from the follow-up team.</p>
    {problem && <p role="alert" className="mt-2 text-sm text-red-800">{problem}</p>}
    {leads && (workers.length ? <ul className="mt-3 space-y-1">{workers.map(worker => <li key={worker.user_id}>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={leads[worker.user_id] === true} disabled={busy !== null}
        onChange={event => void change(worker, event.target.checked)} />{worker.full_name}{busy === worker.user_id && <span role="status" className="text-sm text-slate-600">Saving…</span>}</label>
    </li>)}</ul> : <p className="mt-2 text-sm">Add follow-up team members in Evangelism first.</p>)}
  </details>;
}
