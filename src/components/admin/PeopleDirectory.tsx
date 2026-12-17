"use client";
import {
  departmentName,
  DesignationChip,
  type StaffPerson,
} from "./PersonPicker";
import { designationLabel } from "@/lib/people/designations";
import PulseHint from "./PulseHint";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import MemberProfileReview from "./MemberProfileReview";
import PeopleIntake from "./PeopleIntake";
import TrainingPersonSummary from "./TrainingPersonSummary";
import PersonRecords from "./PersonRecords";
import {
  isUnconfirmedDirectoryPerson,
  type PersonOrigin,
} from "@/lib/people/links";

type Person = {
  id: string;
  full_name: string;
  phone: string | null;
  address: string | null;
  social_contact: string | null;
  requests_school: boolean;
  origin?: PersonOrigin;
};
type Contact = {
  person_id: string;
  email: string;
  member_type: string;
  ministry_emails: boolean;
  partnership_invitations: boolean;
  reviewed_at: string | null;
};
type Programme = {
  import_key: string;
  display_name: string;
  programs: string[];
};
type DirectoryRow = {
  key: string;
  name: string;
  person?: Person;
  account?: StaffPerson;
  programmes: string[];
  member?: boolean;
  visitor?: boolean;
  graduate?: boolean;
  student?: boolean;
};
function combine(
  people: Person[],
  contacts: Record<string, Contact>,
  firstTimers: Set<string>,
  accounts: StaffPerson[],
  school: { person_id: string; graduated_on: string | null }[],
  programmes: Programme[],
  sources: Record<string, string>,
  lead: boolean,
) {
  const rows: DirectoryRow[] = people.map((person) => {
    const profile = contacts[person.id];
    return {
      key: person.id,
      name: person.full_name,
      person,
      programmes: [],
      member: !!profile?.reviewed_at && profile.member_type === "member",
      visitor: profile?.reviewed_at
        ? profile.member_type === "visitor"
        : firstTimers.has(person.id),
    };
  });
  const byPerson = new Map(rows.map((row) => [row.key, row]));
  if (lead) {
    for (const account of accounts) {
      const row = account.person_id && byPerson.get(account.person_id);
      if (row) row.account = account;
      else
        rows.push({
          key: "account-" + account.user_id,
          name: account.full_name,
          account,
          programmes: [],
        });
    }
    for (const course of school) {
      const row = byPerson.get(course.person_id);
      if (row) {
        if (course.graduated_on) row.graduate = true;
        else row.student = true;
      }
    }
    for (const record of programmes) {
      const row = byPerson.get(sources[record.import_key]);
      const labels = record.programs?.length
        ? record.programs
        : ["Programme contact"];
      if (row) row.programmes = [...new Set([...row.programmes, ...labels])];
      else
        rows.push({
          key: "programme-" + record.import_key,
          name: record.display_name,
          programmes: labels,
        });
    }
  }
  return rows;
}

export default function PeopleDirectory({ lead = false }: { lead?: boolean }) {
  const [limit, setLimit] = useState(25);
  const [group, setGroup] = useState("Everyone");
  const [firstTimers, setFirstTimers] = useState<Set<string>>(new Set());
  const [accounts, setAccounts] = useState<StaffPerson[]>([]);
  const [programmes, setProgrammes] = useState<Programme[]>([]);
  const [sources, setSources] = useState<Record<string, string>>({});
  const [school, setSchool] = useState<
    { person_id: string; graduated_on: string | null }[]
  >([]);
  const [partial, setPartial] = useState(false);
  const [contacts, setContacts] = useState<Record<string, Contact>>({});
  const [followup, setFollowup] = useState<Record<string, string>>({});
  const [people, setPeople] = useState<Person[]>([]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");
  const [revision, setRevision] = useState(0);
  const [status, setStatus] = useState("Loading records…");
  useEffect(() => {
    let current = true;
    async function load() {
      const [result, linked, newcomers, staff, events, links, classes] =
        await Promise.all([
          supabase
            .from("congregation_people")
            .select(
              "id,full_name,phone,address,social_contact,requests_school,origin",
            )
            .order("full_name"),
          supabase
            .from("member_profile_intake")
            .select(
              "person_id,email,member_type,ministry_emails,partnership_invitations,reviewed_at",
            )
            .not("person_id", "is", null),
          supabase
            .from("newcomer_followups")
            .select("person_id,status,kind")
            .limit(5000),
          lead ? supabase.rpc("pulse_people_index") : null,
          lead ? supabase.rpc("program_directory_current") : null,
          lead
            ? supabase
                .from("person_source_links")
                .select("source_key,person_id")
                .eq("source_type", "directory_contact")
                .is("unlinked_at", null)
            : null,
          lead
            ? supabase
                .from("foundation_students")
                .select("person_id,graduated_on")
            : null,
        ]);
      if (!current) return;
      setPartial([staff, events, links, classes].some((item) => item?.error));
      setAccounts(staff?.data ?? []);
      setProgrammes(links?.error ? [] : (events?.data ?? []));
      setSources(
        Object.fromEntries(
          (links?.data ?? []).map((row) => [row.source_key, row.person_id]),
        ),
      );
      setSchool(classes?.data ?? []);
      setPeople(result.data ?? []);
      setContacts(
        Object.fromEntries(
          (linked.data ?? []).map((row) => [row.person_id, row]),
        ),
      );
      // Newcomer follow-up status is optional here; the directory still loads without it.
      setFirstTimers(
        new Set(
          (newcomers.data ?? [])
            .filter((row) => row.kind === "first_timer")
            .map((row) => row.person_id),
        ),
      );
      setFollowup(
        newcomers.error
          ? {}
          : Object.fromEntries(
              (newcomers.data ?? []).map((row) => [row.person_id, row.status]),
            ),
      );
      setStatus(
        result.error
          ? "The directory could not load."
          : linked.error
            ? "Contact preferences could not load. Please refresh."
            : "",
      );
    }
    void load();
    return () => {
      current = false;
    };
  }, [revision, lead]);

  const rows = combine(
    people,
    contacts,
    firstTimers,
    accounts,
    school,
    programmes,
    sources,
    lead,
  );
  const query = search.trim().toLowerCase();
  const matches = rows
    .filter((row) => {
      const labels = [
        row.name,
        row.account?.full_name,
        designationLabel(row.account?.designation),
        departmentName(row.account?.department),
        ...row.programmes,
      ];
      if (!labels.some((label) => label?.toLowerCase().includes(query)))
        return false;
      switch (group) {
        case "Members":
          return row.member;
        case "Visitors":
          return row.visitor;
        case "Workers":
          return !!row.account?.department;
        case "Programme contacts":
          return !!row.programmes.length;
        case "Foundation students":
          return row.student;
        case "Graduates":
          return row.graduate;
        default:
          return true;
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const directory = (
    <div className="rounded-2xl bg-white p-6 text-slate-900">
      <div className="flex min-w-0 items-center gap-1">
        <h2 className="text-xl font-semibold">People</h2>
        <PulseHint label="People">
          Search for the person before adding a record. Check for similar names
          to avoid duplicates.
        </PulseHint>
      </div>
      <label>
        Show
        <select
          className="my-2 min-h-11 w-full rounded-xl border px-3"
          value={group}
          data-h-step="Choose a group or search everyone. A programme contact is not automatically a member."
          onChange={(event) => {
            setGroup(event.target.value);
            setLimit(25);
          }}
        >
          {[
            "Everyone",
            "Members",
            "Visitors",
            ...(lead
              ? [
                  "Workers",
                  "Programme contacts",
                  "Foundation students",
                  "Graduates",
                ]
              : []),
          ].map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      {lead && partial && (
        <p role="alert">
          Some groups could not load. Refresh before adding a person.
        </p>
      )}
      <label>
        Find a person
        <input
          data-h-step="Search by name. Expand the matching record to check details."
          className="my-3 block w-full rounded border p-2"
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setLimit(25);
          }}
        />
      </label>
      <p role="status">
        {status ||
          (!matches.length
            ? "No matching records."
            : matches.length === 1
              ? "1 record"
              : matches.length + " records")}
      </p>
      {matches.slice(0, limit).map((row) => {
        const person = row.person;
        const info = (
          <span className="ml-2 inline-flex flex-wrap items-center gap-2 text-sm text-slate-700">
            <DesignationChip value={row.account?.designation} />
            {departmentName(row.account?.department)}
            {row.member && <span>Member</span>}
            {row.visitor && <span>Visitor</span>}
            {row.student && <span>Foundation student</span>}
            {row.graduate && <span>Foundation graduate</span>}
            {row.programmes.length > 0 && (
              <span>{row.programmes.join(", ")}</span>
            )}
          </span>
        );
        if (!person)
          return (
            <details key={row.key} className="border-b py-3">
              <summary className="min-h-11 cursor-pointer">
                {row.name}
                {info}
              </summary>
              {row.account ? (
                <p className="break-all">
                  Confirmed login · {row.account.email}
                </p>
              ) : (
                <p>
                  Programme contact only. Review the match in Past programme
                  contacts before linking.
                </p>
              )}
            </details>
          );
        return (
          <details
            className="border-b py-3"
            key={person.id}
            onToggle={(e) => {
              const open = e.currentTarget.open;
              setExpanded((previous) => ({ ...previous, [person.id]: open }));
            }}
          >
            <summary className="min-h-11 cursor-pointer">
              {person.full_name}
              {info}
              {isUnconfirmedDirectoryPerson(
                person.origin,
                !!contacts[person.id]?.reviewed_at &&
                  contacts[person.id].member_type === "member",
              ) && (
                <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900">
                  From a program · Not a confirmed member
                </span>
              )}
              {followup[person.id] === "no_permission" && (
                <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-800">
                  No contact permission
                </span>
              )}
              {(followup[person.id] === "open" ||
                followup[person.id] === "next_step") && (
                <span className="ml-2 rounded-full bg-pulse-50 px-2 py-0.5 text-xs font-semibold text-pulse-900">
                  Newcomer follow-up open
                </span>
              )}
            </summary>
            {person.phone && <p>Phone: {person.phone}</p>}
            {person.address && <p>Address: {person.address}</p>}
            {person.social_contact && (
              <p>Social contact: {person.social_contact}</p>
            )}
            {person.requests_school && <p>Interested in Foundation School</p>}
            {expanded[person.id] && (
              <>
                {contacts[person.id] && (
                  <div className="mt-3 rounded-lg bg-pulse-50 p-3 text-sm">
                    <p className="break-all">
                      Account email:{" "}
                      {row.account?.email ?? contacts[person.id].email}
                    </p>
                    <p>
                      Self-reported connection:{" "}
                      {contacts[person.id].member_type}
                    </p>
                    <p>
                      Ministry emails:{" "}
                      {contacts[person.id].ministry_emails
                        ? "Opted in"
                        : "Not opted in"}
                    </p>
                    <p>
                      Partnership invitations:{" "}
                      {contacts[person.id].partnership_invitations
                        ? "Opted in"
                        : "Not opted in"}
                    </p>
                    {!contacts[person.id].reviewed_at && (
                      <p>Latest profile changes await review.</p>
                    )}
                  </div>
                )}
                <PersonRecords
                  personId={person.id}
                  onRestored={() => setRevision((v) => v + 1)}
                />
                <TrainingPersonSummary personId={person.id} />
              </>
            )}
          </details>
        );
      })}
      {matches.length > limit && (
        <button
          className="min-h-11 underline"
          type="button"
          onClick={() => setLimit((n) => n + 25)}
        >
          Show more people
        </button>
      )}
    </div>
  );
  return (
    <section className="grid gap-6">
      {directory}
      <MemberProfileReview
        directoryReady={status === ""}
        people={people}
        onReviewed={() => setRevision((v) => v + 1)}
      />
      <PeopleIntake onSaved={() => setRevision((v) => v + 1)} />
    </section>
  );
}
