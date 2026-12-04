"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { PulseService } from "./ServiceSelector";

export default function AddService({ onSaved }: { onSaved: (service: PulseService) => void }) {
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [allowed, setAllowed] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => { let active = true; void supabase.rpc("can_add_pulse_service").then(({ data, error }) => { if (active) setAllowed(!error && data === true); }); return () => { active = false; }; }, []);
  if (!allowed) return null;
  async function save() {
    if (busy) return;
    if (!title.trim() || !date || !time) { setNotice("Enter the service name, date and start time."); return; }
    setBusy(true); setNotice("");
    try {
      const result = await supabase.rpc("add_pulse_service", { p_title: title.trim(), p_date: date, p_time: time });
      if (result.error || !result.data?.service?.id) throw new Error("Could not save the service. Your details are still here. Check your connection and retry.");
      const service = result.data.service as PulseService;
      const future = service.service_date > new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      setNotice(result.data.existing ? `A service already exists at that time: ${service.title}. Use the existing service.` : future ? "Service saved to the shared calendar. It will be available for reports on its service date." : "Service saved and selected.");
      onSaved(service); setOpen(false); setTitle(""); setDate(""); setTime("");
    } catch (error) { setNotice((error as Error).message); }
    finally { setBusy(false); }
  }
  return <div className="col-span-full space-y-3">
    <button type="button" className="min-h-11 rounded-lg border border-purple-800 px-4 text-purple-900" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Close service form" : "Add service"}</button>
    {open && <div className="space-y-3 rounded-xl border bg-purple-50 p-4">
      <p className="text-sm">Saved once for Attendance, Treasury and Media. Times are in WAT.</p>
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
        <label className="sm:col-span-2">Service name<input value={title} onChange={e => setTitle(e.target.value)} maxLength={100} className="min-h-11 w-full rounded-lg border bg-white px-3" /></label>
        <label>Date<input value={date} onChange={e => setDate(e.target.value)} type="date" className="min-h-11 w-full rounded-lg border bg-white px-3" /></label>
        <label>Start time (WAT)<input value={time} onChange={e => setTime(e.target.value)} type="time" className="min-h-11 w-full rounded-lg border bg-white px-3" /></label>
      </fieldset>
      <button type="button" onClick={() => void save()} disabled={busy} className="min-h-11 rounded-lg bg-purple-900 px-4 text-white">{busy ? "Saving…" : "Save service"}</button>
    </div>}
    <p role="status" className="text-sm">{notice}</p>
  </div>;
}
