"use client";
import PulseHint from "./PulseHint";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";

type Assignment = {
  user_id: string; display_name: string; responsibility: string;
  assignment: string; review_on: string; active: boolean;
};
const input = "mt-1 min-h-11 w-full rounded-xl border border-pulse-200 bg-white p-3";
export default function PastorateAccess() {
  const [welfare, setWelfare] = useState(false);
  const [lead, setLead] = useState(false);
  const [rows, setRows] = useState<Assignment[]>([]);
  const [message, setMessage] = useState("Loading pastoral roles…");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const [permission, assignments, responsibility] = await Promise.all([
      supabase.rpc("pastorate_is_lead"),
      supabase.from("pastorate_assignments").select("*").order("display_name"),
      supabase.rpc("my_welfare_role"),
    ]);
    setWelfare(!responsibility.error && responsibility.data === true);
    if (permission.error || assignments.error) {
      setMessage("Pastoral roles could not load. Refresh or ask the Lead Pastor.");
      return;
    }
    setLead(Boolean(permission.data));
    setRows(assignments.data ?? []);
    setMessage("");
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    try {
      const account = await supabase.rpc("pastorate_find_account", { p_email: data.get("email") });
      if (account.error) throw account.error;
      const identity = await supabase.auth.getUser();
      if (!identity.data.user) throw new Error("Please sign in again.");
      const result = await supabase.from("pastorate_assignments").upsert({
        user_id: account.data, display_name: String(data.get("name")).trim(),
        responsibility: String(data.get("responsibility")).trim(),
        assignment: String(data.get("assignment")).trim(), review_on: data.get("review"),
        active: true, approved_by: identity.data.user.id,
      }, { onConflict: "user_id" });
      if (result.error) throw result.error;
      form.reset();
      await load();
      setMessage("Saved. The pastor can open My pastoral role with their own login.");
    } catch { setMessage("Assignment could not be saved. Check the existing login email, your access and connection."); }
    finally { setBusy(false); }
  }
  async function revoke(userId: string, name: string) {
    if (!window.confirm(`Remove ${name}’s pastoral role? They lose this access at once.`)) return;
    setBusy(true);
    const result = await supabase.from("pastorate_assignments").update({ active: false }).eq("user_id", userId).select("user_id");
    if (result.error || result.data?.length !== 1) setMessage("Removal could not be confirmed.");
    else { await load(); setMessage("Pastoral role removed."); }
    setBusy(false);
  }
  return <section className="rounded-2xl border border-pulse-100 bg-white p-6">
    <div className="flex min-w-0 items-center gap-1">
      <h2 className="text-xl font-semibold">{lead ? "Pastoral roles" : "My pastoral role"}</h2>
      <PulseHint label="Pastoral roles">Review the assigned responsibility and review date. For practical training, use Mentoring and supervised service in Training.</PulseHint>
    </div>
    {welfare && <p className="mt-3 font-semibold text-pulse-900">Your additional responsibility is Welfare Pastor.</p>}
    <p role="status" className="my-3">{message}</p>
    {lead && <form onSubmit={assign} className="grid gap-4">
      <p className="text-sm text-slate-600">Use an existing Pulse OS login email. Saving the same account replaces its pastoral role. The role opens the pastor’s own assignment and the Sunday rehearsal guide. Enrol them in training separately.</p>
      <label>Pastor’s name<input name="name" required maxLength={160} className={input}/></label>
      <label>Existing login email<input name="email" type="email" required className={input}/></label>
      <label>Responsibility<input data-h-step="Describe the area of service and what the pastor will oversee." name="responsibility" required minLength={3} maxLength={160} placeholder="Assistant Pastor, Field Pastor or Welfare" className={input}/></label>
      <label>Assignment and authority limits<textarea name="assignment" required minLength={5} maxLength={2000} className={input}/></label>
      <label>Review date<input data-h-step="Choose when to review the assignment together." name="review" type="date" required className={input}/></label>
      <button disabled={busy} className="min-h-11 rounded-xl bg-pulse-950 p-3 text-white">Approve pastoral role</button>
    </form>}
    {rows.map(row => <article key={row.user_id} className="mt-5 border-t pt-4">
      <h3 className="font-semibold">{row.display_name} · {row.responsibility}</h3>
      <p className="mt-2 whitespace-pre-wrap">{row.assignment}</p>
      <p className="mt-2 text-sm">Review {row.review_on} · {row.active ? "Active" : "Removed"}</p>
      {lead && row.active && <button disabled={busy} onClick={() => void revoke(row.user_id, row.display_name)} className="mt-2 min-h-11 rounded-xl border px-4">Remove pastoral role</button>}
    </article>)}
    {!lead && rows.length === 0 && !message && <p>This account has no active pastoral role.</p>}
  </section>;
}
