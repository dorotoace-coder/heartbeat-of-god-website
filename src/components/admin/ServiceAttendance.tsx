"use client";
import PulseHint from "./PulseHint";
import { offerHelp } from "@/lib/help/proactive";
import { workspaceBrand } from "@/lib/workspace-brand";

import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import ServiceSelector, { type PulseService } from "./ServiceSelector";
import AttendanceReports, { attendanceFields as fields, type Counts } from "./AttendanceReports";
import { TIME_LABEL } from "@/lib/pulse/labels";

const columns = "service_date,service_time,men,women,children,first_timers";

export default function ServiceAttendance() {
  const [access, setAccess] = useState<boolean | null>(null);
  const [canSubmit, setCanSubmit] = useState(false);
  const [canCorrect, setCanCorrect] = useState(false);
  const [calendarVersion, setCalendarVersion] = useState(0);
  const [reportsVersion, setReportsVersion] = useState(0);
  const [counts, setCounts] = useState<Counts>({ men: 0, women: 0, children: 0, first_timers: 0 });
  const [saving, setSaving] = useState(false);
  const [service, setService] = useState<PulseService | null>(null);
  const [message, setMessage] = useState("");
  const [accessAttempt, setAccessAttempt] = useState(0);
  const [error, setError] = useState("");
  const total = counts.men + counts.women + counts.children;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const permission = await supabase.from("service_attendance_access").select("can_submit,can_schedule,can_correct").maybeSingle();
      if (cancelled) return;
      if (permission.error) {
        setError("Your access could not be checked.");
        setAccess(false);
        return;
      }
      setAccess(Boolean(permission.data));
      setCanSubmit(permission.data?.can_submit ?? false);
      setCanCorrect(permission.data?.can_correct ?? false);
    }
    void load();
    return () => { cancelled = true; };
  }, [accessAttempt]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !service || service.recorded) return;
    setMessage("");
    setError("");
    if (counts.first_timers > total) {
      setError("Newcomers must be included in the total.");
      return;
    }
    const report = { ...counts, service_date: service.service_date, service_time: service.service_time.slice(0, 5) };
    setSaving(true);
    try {
      const result = await supabase.from("service_attendance").insert(report);
      if (result.error) {
        if (result.error.code === "42501") {
          offerHelp("save");
          setError("Your account could not record this headcount. Check you are signed in with your Attendance login. Your counts are still here.");
          return;
        }
        if (result.error.code === "23503") {
          setError("The service calendar changed. Choose the service again. Your counts are still here.");
          setService(null);
          setCalendarVersion(v => v + 1);
          return;
        }
        if (result.error.code !== "23505") throw result.error;
        const existing = await supabase.from("service_attendance").select(columns)
          .eq("service_date", report.service_date).eq("service_time", report.service_time).single();
        if (existing.error) throw existing.error;
        if (!fields.every(([key]) => existing.data[key] === report[key])) {
          setError("This service already has a different headcount. Ask the service lead to check it.");
          return;
        }
      }
      setMessage(`Saved · ${report.service_date} at ${report.service_time} · ${total} attendees`);
      setService({ ...service, recorded: true });
      setCalendarVersion(v => v + 1);
      setReportsVersion((version) => version + 1);
    } catch {
      offerHelp("save");
      setError("We could not confirm the save. Your counts are still here. Check your connection and retry.");
    } finally {
      setSaving(false);
    }
  }

  const input = "w-full rounded-lg border border-slate-400 bg-white px-3 py-2.5 text-slate-950";

  return (
    <section data-h-tutorial={access ? "Attendance" : undefined} className="mx-auto max-w-3xl space-y-6 text-slate-950">
      <header className="rounded-2xl bg-pulse-900 p-6 text-white sm:p-8">
        <p className="text-sm font-semibold text-pulse-gold">{workspaceBrand.location} · {TIME_LABEL}</p>
        <div className="flex min-w-0 items-center gap-1">
          <h1 className="mt-2 text-3xl font-bold">Service attendance</h1>
          <PulseHint label="Service attendance">{canSubmit
            ? "Choose the service and count each person once. Check the total before saving."
            : "Review saved counts under Recent headcounts. First timers are already included in the total."}</PulseHint>
        </div>
        <p className="mt-2 text-white/90">{canSubmit ? "Record one headcount per service." : "Review attendance by service."}</p>
      </header>
      {access === false && error && <p role="alert">{error} <button type="button" className="underline" onClick={() => { setError(""); setAccess(null); setAccessAttempt(n => n + 1); }}>Try again</button></p>}
      {access === null && <p role="status">Checking attendance access…</p>}
      {access === false && !error && <p className="rounded-lg bg-white p-4">Ask your administrator for attendance access.</p>}
      {canSubmit && (
        <form onSubmit={save} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
          <fieldset disabled={saving} className="grid grid-cols-2 gap-4">
            <legend data-h-step="Start by finding the service. A saved headcount belongs to one service only." className="mb-4 text-lg font-bold">Service details and headcount</legend>
            <ServiceSelector key={calendarVersion} headcount label="Which service are you recording?" value={service} onChange={next => {
              if (message) setCounts({ men: 0, women: 0, children: 0, first_timers: 0 });
              setService(next); setMessage(""); setError("");
            }} />
            {fields.map(([key, label]) => (
              <label key={key} className="text-sm font-semibold">{label}
                <input data-h-task="count" data-h-step="Enter men, women and children. Include newcomers in those counts and record first timers separately. Compare the total, then use Save headcount once." className={input} type="number" inputMode="numeric" min="0" max="100000" required
                  disabled={!service || service.recorded} placeholder={service?.recorded ? "See recent headcounts below" : undefined}
                  value={service?.recorded ? "" : counts[key]} onChange={(event) => setCounts({ ...counts, [key]: Number(event.target.value) })} />
              </label>
            ))}
          </fieldset>
          {!service && <p>Choose a service above to enter the counts.</p>}
          {service?.recorded && !message && <p role="status">This service already has a saved headcount. See Recent headcounts below. You do not need a second one.</p>}
          {service && !service.recorded && <><p className="text-sm">Count newcomers in men, women or children too.</p>
          <p className="font-bold">Total attendance: {total}</p>
          <button data-h-step="Compare the calculated total with your count. Save once and check Recent headcounts." disabled={saving || !service} className="min-h-11 rounded-lg bg-pulse-900 px-5 py-2 font-semibold text-white disabled:opacity-60">
            {saving ? "Saving…" : "Save headcount"}
          </button></>}
          {error && <p role="alert" className="text-red-900">{error}</p>}
          <p role="status" aria-live="polite">{message}</p>
        </form>
      )}
      {access && <details className="rounded-xl border bg-white p-4"><summary data-h-step={canCorrect
        ? "Open Recent headcounts to check the saved total. Correct a counting error or use Move to another service if the date was wrong."
        : "Open Recent headcounts to check the date and total. Ask your leader for a correction if needed. Never enter the same count twice."} className="min-h-11 cursor-pointer font-semibold">Recent headcounts</summary><AttendanceReports version={reportsVersion} canCorrect={canCorrect} /></details>}
    </section>
  );
}
