"use client";

import PulseHint from "./PulseHint";
import MemberAbsenceFollowup from "./MemberAbsenceFollowup";
import DepartmentServiceReports from "./DepartmentServiceReports";
import DutyAbsences from "./DutyAbsences";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import { button, field, dateLabel } from "./preparationShared";

const fields = [
  ["start", "Actual start (Lagos time)", "time"],
  ["end", "Actual end (Lagos time)", "time"],
  ["preacher", "Preacher", "text"],
  ["topic", "Topic", "text"],
  ["scripture", "Bible text", "text"],
  ["salvations", "Salvations", "number"],
  ["rededications", "Rededications", "number"],
  ["holy_spirit", "Holy Spirit baptisms", "number"],
  ["facilities", "Facility issues", "notes"],
  ["attention", "Matters for the Senior Pastor", "notes"],
  ["testimonies", "Testimonies shared", "notes"],
  ["announcements", "Key announcements", "notes"],
  ["observation", "Pastoral observation", "notes"],
] as const;

const statuses = { draft: "Draft", submitted: "Ready for review", returned: "Returned for correction", reviewed: "Reviewed" };
type Facts = {
  headcount: { men: number; women: number; children: number; total: number; first_timers: number } | null;
  offering_recorded: boolean;
  workers: { name: string; arrival: string | null; status: string }[];
};
type Service = {
  id: string; title: string; date: string; time: string;
  status: keyof typeof statuses | null; version: number; pastor_id: string | null;
  pastor_name: string | null; can_edit: boolean; content: Record<string, string> | null;
  review_note: string | null; submitted_at: string | null; reviewed_at: string | null; facts: Facts | null;
};
type ReportState = { lead: boolean; candidates: {id: string; name: string}[]; services: Service[] };

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const { data, error } = await supabase.rpc(name, args).abortSignal(controller.signal);
    if (error) throw error;
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

function ServiceFacts({ facts, frozen }: { facts: Facts; frozen: boolean }) {
  const count = facts.headcount;
  return <section className="rounded-2xl border border-pulse-200 bg-white p-5 space-y-3">
    <h2 className="font-semibold">{frozen ? "Records at submission" : "From Pulse OS"}</h2>
    <p>{count ? `Headcount ${count.total} · ${count.men} men · ${count.women} women · ${count.children} children` : "Headcount has not been recorded."}</p>
    <p>{count ? `Newcomers counted at this service: ${count.first_timers}` : "Newcomer count unavailable."}</p>
    <p>Offering recorded: {facts.offering_recorded ? "Yes" : "No"}</p>
    <h3 className="font-semibold">Worker arrivals and accepted duties</h3>
    {facts.workers.length ? <ul className="space-y-1">{facts.workers.map((item, index) =>
      <li key={index}>{item.name} · {item.status}{item.arrival && ` · ${dateLabel(item.arrival)}`}</li>
    )}</ul> : <p>No worker check-ins or accepted duties recorded.</p>}
    <p className="text-sm text-slate-600">Late is measured against the scheduled start. A missing check-in is shown as Not checked.</p>
  </section>;
}

export default function DutyPastorReport() {
  const requested = useSearchParams().get("service") ?? "";
  const [id, setId] = useState(() => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requested) ? requested : "");
  const [state, setState] = useState<ReportState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const lock = useRef(false);
  useEffect(() => {
    let current = true;
    rpc<ReportState>("duty_reports", { p_service: id || null })
      .then(data => { if (current) { setState(data); setLoadError(false); } })
      .catch(() => { if (current) { setLoadError(true); setState(null); } })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [id, retry]);

  function selectService(value: string) {
    setId(value); setLoading(true); setMessage(""); setFailed(false);
  }

  const service = state?.services.find(item => item.id === id);
  async function save(action: string, extra: Record<string, unknown> = {}) {
    if (!service || lock.current) return;
    lock.current = true;
    setBusy(true); setMessage(""); setFailed(false);
    let saved = false;
    try {
      const version = await rpc<number>("duty_report_save", {
        p_service: service.id, p_version: service.version, p_action: action, ...extra,
      });
      if (version !== service.version + 1) throw Error("Unconfirmed save");
      saved = true;
      setState(await rpc<ReportState>("duty_reports", { p_service: id }));
      setMessage(({ assign: "Duty pastor saved.", save: "Draft saved.", submit: "Report submitted for review.", return: "Report returned for correction.", review: "Report marked reviewed." })[action] ?? "Saved.");
    } catch (error) {
      const code = (error as {code?: string})?.code;
      setFailed(true);
      if (saved) {
        setLoadError(true);
        setState(null);
        setMessage("Saved. Reload the report to see the updated status.");
      } else {
        setMessage(code === "40001"
          ? "This report changed or your last save went through. Copy any unsaved notes before reloading."
          : code === "42501" ? "Your current role or the report status does not allow this action."
          : code === "22023" ? (error as {message: string}).message
          : "Save could not be confirmed. Your entries are still here. Check your connection and retry.");
      }
    } finally { lock.current = false; setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const action = submitter?.value === "submit" ? "submit" : "save";
    const data = new FormData(event.currentTarget);
    if (action === "submit" && !String(data.get("topic") ?? "").trim()) {
      setFailed(true); setMessage("Enter the service topic before submitting.");
      event.currentTarget.querySelector<HTMLInputElement>('[name="topic"]')?.focus();
      return;
    }
    const content = Object.fromEntries(fields.flatMap(([key]) => {
      const value = String(data.get(key) ?? "").trim();
      return value ? [[key, value]] : [];
    }));
    void save(action, { p_content: content });
  }

  function reload() {
    setLoading(true); setRetry(value => value + 1);
  }

  return <section className="space-y-5 pb-24">
    <header>
      <div className="flex min-w-0 items-center gap-1">
        <h1 className="text-3xl font-semibold text-pulse-950">Service reports</h1>
        <PulseHint label="Service reports">Select a service and check the figures already recorded. Review your notes before submitting the report.</PulseHint>
      </div>
      <p className="mt-2 text-slate-600">{state?.lead ? "Choose a service to assign its duty pastor or review the report." : "Choose a service assigned to you."}</p>
      <Link href="/admin" className="inline-flex min-h-11 items-center underline">Home</Link>
    </header>
    {loadError && <p role="alert">Service reports could not load. Try reloading the report.</p>}
    {loading && <p role="status">Loading service reports…</p>}
    {state && <label className="block">Service
      <select className={field} value={id} disabled={busy || loading} onChange={event => selectService(event.target.value)}>
        <option value="">Choose a service</option>
        {state.services.map(item => <option key={item.id} value={item.id}>
          {item.date} · {item.time.slice(0,5)} · {item.title} · {item.status ? statuses[item.status] : "Unassigned"}
        </option>)}
      </select>
    </label>}
    {!loading && state?.services.length === 0 && <p>No services are available to this account.</p>}
    {!loading && service && state && <div key={`${service.id}:${service.version}`} className="space-y-5">
      <p className="font-semibold">{service.status ? statuses[service.status] : "Unassigned"}{service.pastor_name && ` · ${service.pastor_name}`}</p>
      {service.submitted_at && <p className="text-sm">Submitted {dateLabel(service.submitted_at)}</p>}
      {service.status === "reviewed" && service.reviewed_at && <p className="text-sm">Reviewed {dateLabel(service.reviewed_at)}</p>}
      {state.lead && (!service.status || service.status === "draft" || service.status === "returned") &&
        <form className="rounded-2xl border bg-white p-5 space-y-3" onSubmit={event => {
          event.preventDefault();
          void save("assign", {p_pastor: new FormData(event.currentTarget).get("pastor")});
        }}>
          <label className="block">Duty pastor
            <select className={field} name="pastor" defaultValue={service.pastor_id ?? ""} required disabled={busy}>
              <option value="">Choose a pastor</option>
              {state.candidates.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
            </select>
          </label>
          <button className={button} disabled={busy}>Save duty pastor</button>
        </form>}
      <DepartmentServiceReports key={service.id} service={service.id} />
      <DutyAbsences serviceId={service.id} />
      {service.status && <MemberAbsenceFollowup key={service.id} service={service.id} />}
      {service.facts && <ServiceFacts facts={service.facts} frozen={service.status === "submitted" || service.status === "reviewed"} />}
      {service.review_note && <p className="rounded-xl bg-amber-50 p-4 break-words">Correction requested: {service.review_note}</p>}
      {service.can_edit && (service.status === "draft" || service.status === "returned") ?
        <form onSubmit={submit} className="rounded-2xl border bg-white p-5">
          <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-3 font-semibold">Duty pastor’s report</legend>
            <p className="text-sm text-slate-600 sm:col-span-2">Keep notes operational. Record counselling, safeguarding and personal incident details through their restricted channels.</p>
            {fields.map(([name,label,type]) => <label key={name} className={type === "notes" ? "sm:col-span-2" : ""}>{label}
              {type === "notes" ? <textarea className={field} name={name} rows={2} maxLength={600} defaultValue={service.content?.[name] ?? ""} />
                : <input className={field} name={name} type={type} min={type === "number" ? 0 : undefined} max={type === "number" ? 99999 : undefined} maxLength={180} defaultValue={service.content?.[name] ?? ""} />}
            </label>)}
            <div className="flex flex-wrap gap-3 sm:col-span-2">
              <button data-h-step="Save a draft to finish later. Submit only after reviewing the service details." className={button} value="save">Save draft</button>
              <button className="min-h-11 rounded-xl bg-pulse-900 px-4 text-white" value="submit">Submit for review</button>
            </div>
          </fieldset>
        </form> : service.content && <dl className="rounded-2xl border bg-white p-5 space-y-3">
          {fields.map(([key,label]) => service.content?.[key] && <div key={key}><dt className="font-semibold">{label}</dt><dd className="whitespace-pre-wrap break-words">{service.content[key]}</dd></div>)}
        </dl>}
      {state.lead && service.status === "submitted" && <form className="rounded-2xl border bg-white p-5 space-y-3" onSubmit={event => {
        event.preventDefault();
        void save("return", {p_note: new FormData(event.currentTarget).get("note")});
      }}>
        <button type="button" className={button} disabled={busy} onClick={() => void save("review")}>Mark reviewed</button>
        <label className="block">Correction note<textarea className={field} name="note" required maxLength={600} disabled={busy} /></label>
        <button className={button} disabled={busy}>Return for correction</button>
      </form>}
    </div>}
    <p role={failed ? "alert" : "status"} className="break-words">{busy ? "Saving…" : message}</p>
    {(loadError || failed) && <button type="button" className={button} disabled={busy || loading} onClick={reload}>Reload report</button>}
  </section>;
}
