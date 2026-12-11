"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { actionTitle, myNewcomerActions, wat, kindLabels, type NewcomerPlan } from "@/lib/followup/newcomer";

const stateText = { overdue: "Overdue", today: "Due today", upcoming: "Next", done: "Done" } as const;

/** The newcomer checkpoints and next steps assigned to me, soonest first. Shows nothing until there is something to do. */
export default function NewcomerNextAction({ refreshKey = 0 }: { refreshKey?: number }) {
  const [plans, setPlans] = useState<NewcomerPlan[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [problem, setProblem] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    async function load() {
      try {
        const [identity, result] = await Promise.all([supabase.auth.getUser(), supabase.rpc("newcomer_followup_board")]);
        if (!current) return;
        if (result.error) { setPlans([]); setProblem(result.error.code !== "PGRST202"); return; }
        setUserId(identity.data.user?.id ?? null);
        setPlans((result.data ?? []) as NewcomerPlan[]); setProblem(false);
      } catch { if (current) setProblem(true); }
    }
    void load();
    return () => { current = false; };
  }, [refreshKey, attempt]);
  const actions = myNewcomerActions(plans, userId, new Date());
  if (problem) return <p role="alert" className="mt-3 text-sm text-amber-900">Your newcomer follow-ups could not load. <button type="button" className="min-h-11 underline" onClick={() => setAttempt(n => n + 1)}>Retry</button></p>;
  if (!actions.length) return null;
  const [next, ...rest] = actions;
  return <div className="mt-3 space-y-2 rounded-2xl border border-purple-100 bg-[#faf8fc] p-4" aria-label="Newcomer follow-up">
    <p className="text-sm text-slate-600">Newcomer follow-up · {kindLabels[next.plan.kind]}{next.kind === "checkpoint" ? "" : " · Next step"}</p>
    <h3 className="break-words text-xl font-semibold">{actionTitle(next)}</h3>
    <p className={`text-sm font-medium ${next.state === "overdue" ? "text-red-800" : "text-purple-900"}`}>{stateText[next.state]} · {next.state === "overdue" ? "was due" : "due"} {wat(next.due_at)}</p>
    <Link href="/admin?view=followup&assigned=mine" className="inline-flex min-h-11 items-center rounded-xl border border-purple-200 bg-white px-4 font-semibold text-purple-950">Open my follow-ups</Link>
    {rest.length > 0 && <p className="text-sm text-slate-600">{rest.length} more newcomer {rest.length === 1 ? "action" : "actions"} assigned to you.</p>}
  </div>;
}
