"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { wat } from "@/lib/followup/newcomer";
import { TIME_LABEL } from "@/lib/pulse/labels";

type Row = { followup_id: string; full_name: string; reason: string; due_at: string };
const groups = [
  ["overdue_welcome", "Welcome message overdue (24 hours)"],
  ["overdue_call", "Phone call overdue (36 hours)"],
  ["overdue_visit", "Visit or video call overdue (7 days)"],
  ["overdue_next_step", "Next step overdue"],
  ["no_response_review", "No response, awaiting review"],
] as const;

/**
 * Newcomers who need the Follow-Up Lead or Pastor: overdue checkpoints, overdue next steps and No response closures.
 * The database returns names only to those roles; anyone else sees nothing here.
 */
export default function NewcomerAttention({ refreshKey = 0, compact = false }: { refreshKey?: number; compact?: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    void Promise.resolve(supabase.rpc("newcomer_attention")).then(result => {
      if (!current) return;
      if (result.error) {
        // Not a Lead or Pastor, or the feature is not switched on yet: show nothing.
        setState(result.error.code === "42501" || result.error.code === "PGRST202" ? "hidden" : "error"); return;
      }
      setRows((result.data ?? []) as Row[]); setState("ready");
    }, () => { if (current) setState("error"); });
    return () => { current = false; };
  }, [refreshKey, attempt]);
  if (state === "hidden") return null;
  const items = rows ?? [];
  const filled = groups.map(([reason, label]) => ({ reason, label, people: items.filter(row => row.reason === reason) })).filter(group => group.people.length);
  return <section aria-labelledby="newcomer-attention" className={compact ? "rounded-2xl border border-purple-100 bg-white p-5" : "mt-5 rounded-2xl border border-purple-100 bg-[#faf8fc] p-5"}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 id="newcomer-attention" className="font-semibold text-slate-950">Newcomer follow-up</h3>
      {!compact && <Link href="/admin?view=followup" className="inline-flex min-h-11 items-center text-sm font-semibold text-purple-900 underline">Open follow-up board</Link>}
    </div>
    {state === "loading" ? <p role="status" className="mt-2 text-sm">Checking newcomers…</p> :
     state === "error" ? <p role="alert" className="mt-2 text-sm text-red-800">Newcomer follow-up could not load. <button type="button" className="min-h-11 underline" onClick={() => { setState("loading"); setAttempt(n => n + 1); }}>Retry</button></p> :
     !filled.length ? <p className="mt-2 text-sm text-slate-600">No newcomer needs attention right now.</p> :
     <ul className="mt-3 grid gap-2 sm:grid-cols-2">{filled.map(group => <li key={group.reason}>
      <details className="rounded-xl border border-purple-100 bg-white p-3">
        <summary className="min-h-11 cursor-pointer py-2"><span className="mr-2 text-2xl font-semibold tabular-nums text-[#2e1252]">{group.people.length}</span>{group.label}</summary>
        <ul className="mt-1 space-y-1 text-sm">{group.people.map(person => <li key={person.followup_id + group.reason}>
          <span className="font-medium">{person.full_name}</span> <span className="text-slate-600">· {group.reason === "no_response_review" ? "closed" : "was due"} {wat(person.due_at)}</span></li>)}</ul>
      </details></li>)}</ul>}
    {state === "ready" && filled.length > 0 && <p className="mt-2 text-xs text-slate-500">A newcomer can appear in more than one group. Times are {TIME_LABEL}.</p>}
  </section>;
}
