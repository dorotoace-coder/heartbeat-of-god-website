"use client";

import { useEffect, useRef, useState } from "react";
import PulseHint from "./PulseHint";
import { supabase } from "@/lib/supabase";
import { designationLabel } from "@/lib/people/designations";

export type StaffPerson = {
  user_id: string;
  email: string;
  full_name: string;
  designation?: string | null;
  department?: string | null;
  person_id?: string | null;
};

const departments: Record<string, string> = {
  administrator: "Administrator",
  pastor: "Pastor",
  pastorate: "Pastorate",
  attendance: "Attendance",
  treasury_leader: "Treasury",
  media: "Media",
  service_lead: "Service lead",
  foundation_school: "Foundation School",
  followup: "Follow-up",
  evangelism: "Evangelism",
  multiple_assignments: "Multiple departments",
};
export function departmentName(value?: string | null) {
  return value ? (departments[value] ?? "") : "";
}

// Share concurrent requests only. Never retain a previous session's people across screens.
let cache: { owner: string; rows: Promise<StaffPerson[]> } | null = null;
export function clearStaffCache() {
  cache = null;
}
async function fetchPeople(): Promise<StaffPerson[]> {
  const lead = await supabase.rpc("pastorate_is_lead");
  const result = await supabase.rpc(
    lead.data === true ? "pulse_people_index" : "pastor_staff_access",
  );
  if (result.error || !Array.isArray(result.data)) return [];
  return result.data.filter(
    (row) => row.email && row.user_id && row.account_confirmed !== false,
  );
}

export function useStaffPeople() {
  const [people, setPeople] = useState<StaffPerson[] | null>(null);
  useEffect(() => {
    let active = true;
    let owner: string | undefined;
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        owner = data.session?.user.id;
        if (!owner) {
          setPeople([]);
          return;
        }
        if (cache?.owner !== owner) {
          const rows = fetchPeople()
            .catch(() => [])
            .finally(() => {
              if (cache?.rows === rows) clearStaffCache();
            });
          cache = { owner, rows };
        }
        void cache.rows.then((rows) => {
          if (active) setPeople(rows);
        });
      })
      .catch(() => {
        if (active) setPeople([]);
      });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (owner && session?.user.id !== owner)) {
        active = false;
        clearStaffCache();
        setPeople([]);
      }
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);
  return people;
}

/** Name first, email small underneath. Falls back to the email when no name is on file. */
export function DesignationChip({ value }: { value?: string | null }) {
  const label = designationLabel(value);
  if (!label) return null;
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-pulse-200/70 bg-pulse-100/60 px-2 py-0.5 text-[11px] font-semibold text-pulse-800">
      {label}
    </span>
  );
}

export function PersonName({
  name,
  email,
  designation,
}: {
  name?: string | null;
  email?: string | null;
  designation?: string | null;
}) {
  const clean = name?.trim();
  const hasName = !!clean && clean.toLowerCase() !== email?.toLowerCase();
  return (
    <span className="block min-w-0">
      <span className="flex flex-wrap items-center gap-1.5">
        <span className="font-semibold text-slate-950">
          {hasName ? clean : email || "Unnamed"}
        </span>
        <DesignationChip value={designation} />
      </span>
      {hasName && email && (
        <span className="block break-all text-xs text-slate-500">{email}</span>
      )}
    </span>
  );
}

/** Name search never selects a person automatically, even for an exact match. */
type PickerProps = {
  name: string;
  label: string;
  fieldClass: string;
  required?: boolean;
  hint?: string;
  nameLabel?: string;
  manualLabel?: string;
  onEmail?: (email: string) => void;
};
export function AccountField(props: PickerProps) {
  const people = useStaffPeople();
  return <PersonPicker {...props} people={people} />;
}

export function PersonPicker({
  name,
  label,
  people,
  fieldClass,
  required = true,
  hint,
  nameLabel,
  manualLabel,
  onEmail,
}: PickerProps & { people: StaffPerson[] | null }) {
  const [query, setQuery] = useState("");
  const [choice, setChoice] = useState("");
  const [manual, setManual] = useState(false);
  const root = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    const form = root.current?.form;
    function reset() {
      setQuery("");
      setChoice("");
      setManual(false);
      onEmail?.("");
    }
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [onEmail]);
  const chosen = people?.find((p) => p.user_id === choice);
  const term = query.trim().toLowerCase();
  const matches = term
    ? people
        ?.filter((p) =>
          [
            p.full_name,
            designationLabel(p.designation),
            departmentName(p.department),
          ].some((text) => text?.toLowerCase().includes(term)),
        )
        .slice(0, 8)
    : [];
  const change = (person?: StaffPerson) => {
    setChoice(person?.user_id ?? "");
    setQuery("");
    onEmail?.(person?.email ?? "");
  };
  return (
    <fieldset ref={root} className="grid min-w-0 gap-2">
      <legend className="text-sm font-semibold">
        {label} {!required && (hint ?? "(optional)")}
      </legend>
      {people === null ? (
        <label>
          <select className={fieldClass} required aria-label={label}>
            <option value="">Loading people…</option>
          </select>
        </label>
      ) : manual || !people.length ? (
        <>
          {!manual && !people.length && (
            <p className="text-sm text-slate-700">
              No names available here. Check the sign-in address before saving.
            </p>
          )}
          {nameLabel && (
            <label>
              {nameLabel}
              <input
                name="name"
                required
                maxLength={160}
                className={fieldClass}
              />
            </label>
          )}
          <label>
            {manualLabel ?? label + " (sign-in email)"}
            <input
              type="email"
              name={name}
              autoComplete="off"
              required={required}
              maxLength={254}
              className={fieldClass}
              onChange={(e) => onEmail?.(e.target.value)}
            />
          </label>
          {people.length > 0 && (
            <button
              type="button"
              className="min-h-11 text-left underline"
              onClick={() => {
                change();
                setManual(false);
              }}
            >
              Find by name
            </button>
          )}
        </>
      ) : chosen ? (
        <>
          <input type="hidden" name={name} value={chosen.email} />
          {nameLabel && (
            <input type="hidden" name="name" value={chosen.full_name} />
          )}
          <div className="flex items-center justify-between gap-2 rounded-xl border p-3">
            <PersonName
              name={chosen.full_name}
              email={chosen.email}
              designation={chosen.designation}
            />
            <button
              type="button"
              className="min-h-11 shrink-0 px-2 underline"
              onClick={() => change()}
            >
              Change
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center gap-1">
            <input
              type="search"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
              ref={(el) => {
                el?.setCustomValidity(
                  required || query ? "Choose someone from the list." : "",
                );
              }}
              data-h-task="pick-account"
              data-h-step="Search by name and check the account before selecting it. Choose Change to start again."
              aria-label={`Search ${label.toLowerCase()} by name`}
              placeholder="Find by name or title"
              className={fieldClass}
            />
            <PulseHint label={label + " search"}>
              Check the title, department and sign-in address when names are
              similar. Selecting a person does not save the form.
            </PulseHint>
          </div>
          {!required && <input type="hidden" name={name} value="" />}
          {term && (
            <ul className="grid max-h-72 gap-1 overflow-auto rounded-xl border bg-white p-1">
              {matches?.map((p) => (
                <li key={p.user_id}>
                  <button
                    type="button"
                    onClick={() => change(p)}
                    className="min-h-11 w-full rounded-lg px-3 py-2 text-left hover:bg-pulse-100 focus-visible:bg-pulse-100"
                  >
                    <PersonName
                      name={p.full_name}
                      email={p.email}
                      designation={p.designation}
                    />
                    <span className="text-sm text-slate-700">
                      {departmentName(p.department)}
                    </span>
                  </button>
                </li>
              ))}
              {!matches?.length && (
                <li className="p-2">
                  No matching account. Check the spelling or the person’s
                  profile.
                </li>
              )}
            </ul>
          )}
          {manualLabel && (
            <button
              type="button"
              className="min-h-11 text-left text-sm underline"
              onClick={() => {
                change();
                setManual(true);
              }}
            >
              {manualLabel === "Their email address"
                ? "Invite a new person by email"
                : "Use an existing sign-in email"}
            </button>
          )}
        </>
      )}
    </fieldset>
  );
}
