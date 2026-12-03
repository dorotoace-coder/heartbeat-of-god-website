"use client";
import { useRef, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";

type PersonInput = {
  full_name: string | null; phone: string | null; address: string | null;
  social_contact: string | null; first_visit: string | null; requests_school: boolean;
};

export default function PeopleIntake({ onSaved }: { onSaved?: () => void }) {
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const submission = useRef<{ id: string; signature: string; person: PersonInput } | null>(null);
  const [retryRequired, setRetryRequired] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const value = (key: string) => String(data.get(key) ?? "").trim() || null;
    const person = retryRequired && submission.current ? submission.current.person : {
      full_name: value("name"), phone: value("phone"), address: value("address"),
      social_contact: value("social"), first_visit: value("first_visit"), requests_school: data.has("school")
    };
    const signature = JSON.stringify(person);
    if (submission.current && submission.current.signature !== signature) {
      setMessage("Retry the original details first to confirm whether they were saved.");
      return;
    }
    submission.current ??= { id: crypto.randomUUID(), signature, person };
    setSaving(true);
    try {
      const result = await supabase.from("congregation_people").insert({
        id: submission.current.id, ...person
      });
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
      form.reset();
      submission.current = null;
      setRetryRequired(false);
      setMessage("Person recorded.");
      onSaved?.();
    } catch { setRetryRequired(true); setMessage("Your details are still here. Retry the same person to confirm the save."); }
    finally { setSaving(false); }
  }
  return <form onSubmit={save} className="grid gap-4 rounded-2xl bg-white p-6 text-slate-900">
    <h2 className="text-xl font-semibold">Member or first-time visitor</h2>
    <fieldset disabled={saving || retryRequired} className="grid gap-4">
    <label>Full name<input className="block w-full rounded border p-2" name="name" maxLength={160} required /></label>
    <label>Phone (optional)<input className="block w-full rounded border p-2" name="phone" type="tel" /></label>
    <label>Address (optional)<input className="block w-full rounded border p-2" name="address" /></label>
    <label>Social media contact (optional)<input className="block w-full rounded border p-2" name="social" /></label>
    <label>First visit, if known<input className="block rounded border p-2" name="first_visit" type="date" /></label>
    <label><input name="school" type="checkbox" /> Interested in Foundation School</label>
    </fieldset>
    <button className="rounded-lg bg-purple-900 px-4 py-3 text-white" disabled={saving}>{saving ? "Saving…" : retryRequired ? "Retry save" : "Save person"}</button>
    <p role="status">{message}</p>
  </form>;
}
