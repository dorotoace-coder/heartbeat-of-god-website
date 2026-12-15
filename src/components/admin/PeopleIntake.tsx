"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import { intakeMessage } from "@/lib/followup/newcomer";

type Newcomer = "" | "first_timer" | "new_convert";
type PersonInput = {
  full_name: string | null; phone: string | null; address: string | null;
  social_contact: string | null; first_visit: string | null; requests_school: boolean;
  newcomer: Newcomer; permission: boolean;
};
type Summary = { open: number; overdue: number; unassigned: number; awaiting_review: number };

export default function PeopleIntake({ onSaved, newcomerOnly = false }: { onSaved?: () => void; newcomerOnly?: boolean }) {
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [newcomer, setNewcomer] = useState<Newcomer>(newcomerOnly ? "first_timer" : "");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [revision, setRevision] = useState(0);
  const submission = useRef<{ id: string; signature: string; person: PersonInput } | null>(null);
  const [retryRequired, setRetryRequired] = useState(false);
  useEffect(() => {
    let current = true;
    // Operational counts only; hidden when unavailable to this account.
    void Promise.resolve(supabase.rpc("newcomer_followup_summary")).then(result => {
      if (current) setSummary(result.error ? null : result.data as Summary);
    }, () => { if (current) setSummary(null); });
    return () => { current = false; };
  }, [revision]);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const value = (key: string) => String(data.get(key) ?? "").trim() || null;
    const person: PersonInput = retryRequired && submission.current ? submission.current.person : {
      full_name: value("name"), phone: value("phone"), address: value("address"),
      social_contact: value("social"), first_visit: value("first_visit"), requests_school: data.has("school"),
      newcomer, permission: newcomer !== "" && data.has("permission"),
    };
    const signature = JSON.stringify(person);
    if (submission.current && submission.current.signature !== signature) {
      setMessage("Retry the original details first to confirm whether they were saved.");
      return;
    }
    submission.current ??= { id: crypto.randomUUID(), signature, person };
    setSaving(true);
    try {
      const { newcomer: kind, permission, ...details } = person;
      let done = "Person recorded.";
      if (kind) {
        // A newcomer is saved with their follow-up plan in one step, so a retry can never start a second plan.
        const result = await supabase.rpc("newcomer_intake", {
          p_id: submission.current.id, p_name: details.full_name, p_phone: details.phone, p_address: details.address,
          p_social: details.social_contact, p_first_visit: details.first_visit, p_school: details.requests_school,
          p_kind: kind, p_permission: permission,
        });
        if (result.error) {
          if (result.error.code === "23505") {
            setRetryRequired(true);
            setMessage("This registration conflicts with a previous save. Ask the follow-up lead to review it before trying again.");
            return;
          }
          if (!retryRequired && ["HB051", "23514", "23502", "22007", "42501", "PGRST301", "PGRST202"].includes(result.error.code)) {
            submission.current = null;
            setRetryRequired(false);
            setMessage(result.error.code === "42501" ? "Your account cannot save this person. Check your Attendance assignment."
              : result.error.code === "PGRST202" ? "Newcomer follow-up is not switched on yet. Please try again later."
              : "Check the name, newcomer type and date, then save again.");
            return;
          }
          throw result.error;
        }
        done = intakeMessage(result.data);
      } else {
        const result = await supabase.from("congregation_people").insert({ id: submission.current.id, ...details });
        if (result.error && result.error.code !== "23505") {
          if (!retryRequired && ["23514", "23502", "22007", "42501", "PGRST301"].includes(result.error.code)) {
            submission.current = null;
            setRetryRequired(false);
            setMessage(result.error.code === "42501"
              ? "Your account cannot save this person. Check your Attendance assignment."
              : "Check the name and date, then save again.");
            return;
          }
          throw result.error;
        }
      }
      form.reset();
      setNewcomer(newcomerOnly ? "first_timer" : "");
      submission.current = null;
      setRetryRequired(false);
      setMessage(done);
      setRevision(n => n + 1);
      onSaved?.();
    } catch { setRetryRequired(true); setMessage("Your details are still here. Retry the same person to confirm the save."); }
    finally { setSaving(false); }
  }
  return <form onSubmit={save} className="grid gap-4 rounded-2xl bg-white p-6 text-slate-900">
    <h2 className="text-xl font-semibold">Person details</h2>
    <fieldset disabled={saving || retryRequired} className="grid gap-4">
    <label>Full name<input className="block w-full rounded border p-2" name="name" maxLength={160} required /></label>
    <label>Phone (optional)<input className="block w-full rounded border p-2" name="phone" type="tel" /></label>
    <label>Address (optional)<input className="block w-full rounded border p-2" name="address" /></label>
    <label>Social media contact (optional)<input className="block w-full rounded border p-2" name="social" /></label>
    <label>First visit, if known<input className="block rounded border p-2" name="first_visit" type="date" /></label>
    <label>Who is this?<select className="block min-h-11 w-full rounded border bg-white p-2" name="newcomer" value={newcomer} onChange={event => setNewcomer(event.target.value as Newcomer)}>
      {!newcomerOnly && <option value="">Member or regular attender</option>}<option value="first_timer">Newcomer (first visit)</option><option value="new_convert">Newcomer (new convert)</option>
    </select></label>
    {newcomer && <div className="grid gap-2 rounded-xl bg-pulse-50 p-3 text-sm">
      <label className="flex min-h-11 items-center gap-2 font-semibold"><input name="permission" type="checkbox" /> They agreed to be contacted for follow-up (message, call and visit).</label>
      <p className="text-slate-700">Possible matches wait for review. With permission, a follow-up worker gets three steps: a welcome message within 24 hours, a phone call within 36 hours and a visit or video call within 7 days. Without it, the person is saved with no follow-up tasks.</p>
    </div>}
    <label><input name="school" type="checkbox" /> Interested in Foundation School</label>
    </fieldset>
    <button className="rounded-lg bg-pulse-900 px-4 py-3 text-white" disabled={saving}>{saving ? "Saving…" : retryRequired ? "Retry save" : "Save person"}</button>
    <p role="status">{message}</p>
    {summary && (summary.open > 0 || summary.awaiting_review > 0) && <p className="text-sm text-slate-600">Newcomer follow-up: {summary.open} open · {summary.overdue} overdue{summary.unassigned ? ` · ${summary.unassigned} without a follow-up worker` : ""}{summary.awaiting_review ? ` · ${summary.awaiting_review} awaiting lead review` : ""}</p>}
  </form>;
}
