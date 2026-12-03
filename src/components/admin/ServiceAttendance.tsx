"use client";
import { offerHelp } from "@/lib/help/proactive";
import { workspaceBrand } from "@/lib/workspace-brand";

import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import ServiceSelector, { type PulseService } from "./ServiceSelector";
import AttendanceReports, { attendanceFields as fields, type Counts } from "./AttendanceReports";

const columns = "service_date,service_time,men,women,children,first_timers";

export default function ServiceAttendance() {
  const [access, setAccess] = useState<boolean | null>(null);
  const [canSubmit, setCanSubmit] = useState(false);
  const [canSchedule, setCanSchedule] = useState(false);
  const [canCorrect, setCanCorrect] = useState(false);
  const [calendarVersion, setCalendarVersion] = useState(0);
  const [scheduleMessage, setScheduleMessage] = useState("");
  const [scheduling, setScheduling] = useState(false);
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
      setCanSchedule(permission.data?.can_schedule ?? false);
      setCanCorrect(permission.data?.can_correct ?? false);
    }
    void load();
    return () => { cancelled = true; };
  }, [accessAttempt]);

  async function schedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (scheduling) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setScheduling(true);
    setScheduleMessage("");
    try {
      const { error } = await supabase.from("pulse_services").insert({
        title: String(data.get("title")).trim(),
        service_date: data.get("date"),
        service_time: data.get("time"),
      });
      if (error) {
        setScheduleMessage(error.code === "23505"
          ? "A service already exists at that date and time."
          : "The service could not be saved. Check your connection and try again.");
        return;
      }
      setService(null);
      setCalendarVersion((version) => version + 1);
      form.reset();
      setScheduleMessage("Service saved. It will appear in both forms on its scheduled date.");
    } catch {
      setScheduleMessage("Check your connection and try saving the same service again.");
    } finally {
      setScheduling(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !service || service.recorded) return;
    setMessage("");
    setError("");
    if (counts.first_timers > total) {
      setError("First-timers must already be included in the total attendance.");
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
          setError("A different report already exists for this service. Ask the service lead to check it and correct it if needed.");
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
    <section className="mx-auto max-w-3xl space-y-6 text-slate-950">
      <header className="rounded-2xl bg-[#2E1252] p-6 text-white sm:p-8">
        <p className="text-sm font-semibold text-[#FFC83D]">{workspaceBrand.location} · West Africa Time</p>
        <h1 className="mt-2 text-3xl font-bold">Service attendance</h1>
        <p className="mt-2 text-white/90">Record one headcount per service.</p>
      </header>
      {access === false && error && <p role="alert">{error} <button type="button" className="underline" onClick={() => { setError(""); setAccess(null); setAccessAttempt(n => n + 1); }}>Try again</button></p>}
      {access === null && <p role="status">Checking attendance access…</p>}
      {access === false && !error && <p className="rounded-lg bg-white p-4">Ask your administrator for attendance access.</p>}
      {canSchedule && (
        <details className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
          <summary className="cursor-pointer font-bold">Add a service to the calendar</summary>
          <form onSubmit={schedule} className="mt-4 space-y-4">
            <fieldset disabled={scheduling} className="grid gap-4 sm:grid-cols-2">
              <label className="sm:col-span-2">Service name<input className={input} name="title" maxLength={100} required /></label>
              <label>Date<input className={input} name="date" type="date" required /></label>
              <label>Start time (WAT)<input className={input} name="time" type="time" required /></label>
            </fieldset>
            <button disabled={scheduling} className="min-h-11 rounded-lg bg-[#2E1252] px-5 text-white disabled:opacity-60">
              {scheduling ? "Saving…" : "Save service"}
            </button>
            <p role="status">{scheduleMessage}</p>
          </form>
        </details>
      )}
      {canSubmit && (
        <form onSubmit={save} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
          <fieldset disabled={saving} className="grid grid-cols-2 gap-4">
            <legend className="mb-4 text-lg font-bold">Service details and headcount</legend>
            <ServiceSelector key={calendarVersion} headcount label="Which service are you recording?" value={service} onChange={next => {
              if (message) setCounts({ men: 0, women: 0, children: 0, first_timers: 0 });
              setService(next); setMessage(""); setError("");
            }} />
            {service && !service.recorded && fields.map(([key, label]) => (
              <label key={key} className="text-sm font-semibold">{label}
                <input className={input} type="number" inputMode="numeric" min="0" max="100000" required
                  value={counts[key]} onChange={(event) => setCounts({ ...counts, [key]: Number(event.target.value) })} />
              </label>
            ))}
          </fieldset>
          {!service && <p>Choose a service to enter its headcount.</p>}
          {service?.recorded && !message && <p role="status">Already saved. You can check the totals under Recent reports.</p>}
          {service && !service.recorded && <><p className="text-sm">Include first-timers in the men, women, or children counts above.</p>
          <p className="font-bold">Total attendance: {total}</p>
          <button disabled={saving || !service} className="min-h-11 rounded-lg bg-[#2E1252] px-5 py-2 font-semibold text-white disabled:opacity-60">
            {saving ? "Saving…" : "Save headcount"}
          </button></>}
          {error && <p role="alert" className="text-red-900">{error}</p>}
          <p role="status" aria-live="polite">{message}</p>
        </form>
      )}
      {access && <details className="rounded-xl border bg-white p-4"><summary className="cursor-pointer font-semibold">Recent reports</summary><AttendanceReports version={reportsVersion} canCorrect={canCorrect} /></details>}
    </section>
  );
}
