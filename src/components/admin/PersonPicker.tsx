"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { designationLabel } from "@/lib/people/designations";

export type StaffPerson = { user_id: string; email: string; full_name: string; designation?: string | null };

let cache: Promise<StaffPerson[]> | null = null;

export function clearStaffCache() { cache = null; }

function loadStaff(): Promise<StaffPerson[]> {
  cache ??= Promise.resolve(supabase.rpc("pastor_staff_access")).then(result => {
    const rows = (result.data ?? []) as StaffPerson[];
    const seen = new Map<string, StaffPerson>();
    for (const row of rows) if (row.email && !seen.has(row.user_id)) seen.set(row.user_id, row);
    return [...seen.values()].sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email));
  }, () => []);
  return cache;
}

/** Loads staff the signed-in pastor can see, once per page. Empty when the list is not available. */
export function useStaffPeople() {
  const [people, setPeople] = useState<StaffPerson[] | null>(null);
  useEffect(() => {
    let active = true;
    void loadStaff().then(list => { if (active) setPeople(list); });
    return () => { active = false; };
  }, []);
  return people;
}

/** Name first, email small underneath. Falls back to the email when no name is on file. */
export function DesignationChip({ value }: { value?: string | null }) {
  const label = designationLabel(value);
  if (!label) return null;
  return <span className="inline-flex shrink-0 items-center rounded-full border border-pulse-200/70 bg-pulse-100/60 px-2 py-0.5 text-[11px] font-semibold text-pulse-800">{label}</span>;
}

export function PersonName({ name, email, designation }: { name?: string | null; email?: string | null; designation?: string | null }) {
  const clean = name?.trim();
  const hasName = !!clean && clean.toLowerCase() !== email?.toLowerCase();
  return (
    <span className="block min-w-0">
      <span className="flex flex-wrap items-center gap-1.5">
        <span className="font-semibold text-slate-950">{hasName ? clean : email || "Unnamed"}</span>
        <DesignationChip value={designation} />
      </span>
      {hasName && email && <span className="block break-all text-xs text-slate-500">{email}</span>}
    </span>
  );
}

/**
 * Choose a person by name. Submits their email under `name` so existing
 * server actions keep working. Shows a plain email box when no list is available.
 */
export function PersonPicker({ name, label, people, fieldClass, required = true, hint }: { name: string; label: string; people: StaffPerson[] | null; fieldClass: string; required?: boolean; hint?: string }) {
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<StaffPerson | null>(null);

  if (people === null) return <p role="status" className="text-sm text-slate-600">Loading people…</p>;
  if (people.length === 0) {
    return (
      <label>
        {label} (sign-in email)
        <input name={name} type="email" autoComplete="off" required={required} placeholder={hint} className={fieldClass} />
      </label>
    );
  }

  const q = query.trim().toLowerCase();
  const matches = people.filter(p => !q || p.full_name?.toLowerCase().includes(q) || p.email.toLowerCase().includes(q) || (designationLabel(p.designation) ?? "").toLowerCase().includes(q)).slice(0, 8);

  return (
    <fieldset className="grid gap-2">
      <legend className="text-sm font-semibold">{label}{!required && <span className="font-normal text-slate-500"> {hint ?? "(optional)"}</span>}</legend>
      <input
        name={name}
        value={chosen?.email ?? ""}
        onChange={() => undefined}
        required={required}
        tabIndex={-1}
        aria-hidden
        className="sr-only"
        onInvalid={e => e.currentTarget.setCustomValidity("Choose a person from the list.")}
        onInput={e => e.currentTarget.setCustomValidity("")}
      />
      {chosen ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-pulse-200 bg-white/70 px-3 py-2">
          <PersonName name={chosen.full_name} email={chosen.email} designation={chosen.designation} />
          <button type="button" className="min-h-11 shrink-0 rounded-lg px-3 text-sm font-semibold text-pulse-800 hover:bg-pulse-100" onClick={() => setChosen(null)}>Change</button>
        </div>
      ) : (
        <>
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search by name or title"
            aria-label={`Search ${label.toLowerCase()} by name`}
            className={fieldClass}
          />
          <ul className="grid max-h-72 gap-1 overflow-auto rounded-xl border border-pulse-200 bg-white/60 p-1">
            {matches.length === 0 && <li className="px-3 py-2 text-sm text-slate-600">No one matches.</li>}
            {matches.map(p => (
              <li key={p.user_id}>
                <button type="button" onClick={() => setChosen(p)} className="flex min-h-11 w-full items-center rounded-lg px-3 py-1.5 text-left hover:bg-pulse-100 focus-visible:bg-pulse-100">
                  <PersonName name={p.full_name} email={p.email} designation={p.designation} />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </fieldset>
  );
}
