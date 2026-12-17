"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { PersonName, clearStaffCache } from "./PersonPicker";
import { DESIGNATIONS, DESIGNATION_LABEL } from "@/lib/people/designations";

type Staff = {
  user_id: string;
  email: string;
  full_name: string;
  department: string;
  account_confirmed: boolean;
  last_sign_in_at: string | null;
  designation?: string | null;
};

const labels: Record<string, string> = {
  pastor: "Pastor",
  administrator: "Administrator (no Treasury)",
  treasury_leader: "Treasury Leader",
  service_lead: "Service Lead",
  attendance: "Attendance and people",
  media: "Media",
  foundation_school: "Foundation School",
  evangelism: "Evangelism", followup: "Follow-up",
  multiple_assignments: "More than one role — check",
};

export default function PastorStaffAccess() {
  const [staff, setStaff] = useState<Staff[] | null>(null);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let current = true;
    async function load() {
      const result = await supabase.rpc("pastor_staff_access");
      if (!current) return;
      setError(!!result.error);
      setStaff(result.error ? null : result.data ?? []);
    }
    void load();
    return () => { current = false; };
  }, [revision]);

  return <section className="rounded-3xl border border-pulse-100 bg-white p-5 shadow-sm sm:p-7" aria-labelledby="staff-access-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-pulse-700">Private oversight</p>
        <h2 id="staff-access-title" className="mt-1 font-serif text-2xl text-pulse-900">Staff access</h2>
        <p className="mt-2 max-w-2xl text-sm text-slate-600">Assigned department, confirmed email, and last recorded sign-in. A past sign-in does not mean the person is online now.</p></div>
      <button type="button" onClick={() => { setStaff(null); setRevision(value => value + 1); }}
        className="min-h-11 rounded-xl border border-pulse-200 px-4 text-sm font-semibold text-pulse-900">Refresh</button>
    </div>
    {error ? <p role="alert" className="mt-5 text-sm text-red-800">Staff access could not load. Try refreshing.</p> :
      staff === null ? <p role="status" className="mt-5 text-sm text-slate-600">Loading staff access…</p> :
      staff.length === 0 ? <p className="mt-5 text-sm text-slate-600">No assigned staff accounts were found.</p> :
      <ul className="mt-5 grid gap-3 sm:grid-cols-2">
        {staff.map(person => <li key={person.user_id} className="rounded-2xl border border-pulse-100 bg-pulse-25 p-4">
          <PersonName name={person.full_name} email={person.email} designation={person.designation} />
          <DesignationSelect person={person} onSaved={() => setRevision(r => r + 1)} />
          <p className="mt-3 text-sm font-semibold text-pulse-950">{labels[person.department] ?? person.department}</p>
          <p className="mt-1 text-sm text-slate-600">{person.account_confirmed ? "Email confirmed" : "Email not confirmed"}</p>
          <p className="mt-1 text-sm text-slate-600">Last sign-in: {person.last_sign_in_at ? new Date(person.last_sign_in_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) + " (your device time)" : "No sign-in recorded"}</p>
        </li>)}
      </ul>}
  </section>;
}

function DesignationSelect({ person, onSaved }: { person: Staff; onSaved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  return <label className="mt-3 block text-xs font-semibold text-slate-600">
    Title
    <select
      className="mt-1 block min-h-11 w-full rounded-lg border border-pulse-200 bg-white px-2 text-sm font-normal text-slate-950"
      value={person.designation ?? ""}
      disabled={busy}
      onChange={async e => {
        setBusy(true); setNote("");
        const result = await supabase.rpc("set_staff_designation", { p_user: person.user_id, p_designation: e.target.value });
        setBusy(false);
        if (result.error) setNote("Title not saved. Try again.");
        else { clearStaffCache(); onSaved(); }
      }}
    >
      <option value="">No title</option>
      {DESIGNATIONS.map(d => <option key={d} value={d}>{DESIGNATION_LABEL[d]}</option>)}
    </select>
    {note && <span role="alert" className="mt-1 block font-normal text-red-800">{note}</span>}
  </label>;
}
