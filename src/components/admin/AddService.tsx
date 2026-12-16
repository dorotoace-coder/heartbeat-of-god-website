"use client";
import PulseHint from "./PulseHint";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { PulseService } from "./ServiceSelector";
import { TIME_LABEL } from "@/lib/pulse/labels";

export default function AddService({ onSaved, label = "Add service", onBusyChange }: { onSaved: (service: PulseService) => void | Promise<void>; label?: string; onBusyChange?: (busy: boolean) => void }) {
  // Read the actual fields on save: autofill and native date/time editors do not
  // always dispatch React change events before a click (notably in Safari).
  const titleInput = useRef<HTMLInputElement>(null), dateInput = useRef<HTMLInputElement>(null), timeInput = useRef<HTMLInputElement>(null);
  const saving = useRef(false);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [accessError, setAccessError] = useState(false);
  const [accessAttempt, setAccessAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [invalid, setInvalid] = useState("");
  useEffect(() => {
    let active = true;
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 12000);
    void (async () => {
      try {
        const {data, error} = await supabase.rpc("can_add_pulse_service").abortSignal(controller.signal);
        if (error || typeof data !== "boolean") throw Error("Access check failed");
        if (active) setAllowed(data);
      } catch { if (active) setAccessError(true); }
      finally { clearTimeout(timer); }
    })();
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [accessAttempt]);
  if (accessError) return <div className="space-y-2"><p role="alert">Service creation access could not be checked. Your permissions have not changed.</p><button type="button" className="min-h-11 rounded-lg border border-pulse-800 px-4" onClick={() => { setAccessError(false); setAllowed(null); setAccessAttempt(n => n + 1); }}>Retry calendar access</button></div>;
  if (allowed === null) return <p role="status">Checking service creation access…</p>;
  if (!allowed) return null;
  async function save() {
    if (saving.current) return;
    const title = titleInput.current?.value.trim() ?? "", date = dateInput.current?.value ?? "", time = timeInput.current?.value ?? "";
    const missing = !title ? ["title", "Enter the service name.", titleInput] as const : !date ? ["date", "Choose a complete service date.", dateInput] as const : !time ? ["time", "Choose a complete start time, including AM or PM if shown.", timeInput] as const : null;
    if (missing) { setInvalid(missing[0]); setNotice(missing[1]); missing[2].current?.focus(); return; }
    if (!dateInput.current?.checkValidity() || !timeInput.current?.checkValidity()) { setNotice("Check the date and start time."); return; }
    saving.current = true; setBusy(true); onBusyChange?.(true); setNotice(""); setInvalid("");
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 12000);
    try {
      const result = await supabase.rpc("add_pulse_service", { p_title: title, p_date: date, p_time: time }).abortSignal(controller.signal);
      if (result.error || !result.data?.service?.id) throw new Error("Could not save the service. Your details are still here. Check your connection and retry.");
      const service = result.data.service as PulseService;
      const future = service.service_date > new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      setNotice(result.data.existing ? `A service already exists at that time: ${service.title}. Use the existing service.` : future ? "Service saved to the shared calendar. It will be available for reports on its service date." : "Service saved and selected.");
      await onSaved(service); setOpen(false);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Save could not be confirmed. Your details are still here; retry the same service."); }
    finally { clearTimeout(timer); saving.current = false; setBusy(false); onBusyChange?.(false); }
  }
  return <div className="col-span-full space-y-3">
    <button data-h-step="Only add a missing service. Check its name, date and Lagos start time before saving." type="button" disabled={busy} className="min-h-11 rounded-lg border border-pulse-800 px-4 text-pulse-900 disabled:opacity-50" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Close service form" : label}</button>
    {open && <div className="space-y-3 rounded-xl border bg-pulse-50 p-4" onKeyDown={e => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) { e.preventDefault(); void save(); } }}>
      <p className="text-sm">Shared with Attendance, Treasury, Media and Service preparation. Times are {TIME_LABEL}.</p>
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
        <label className="sm:col-span-2">Service name<input ref={titleInput} aria-invalid={invalid === "title"} autoComplete="off" maxLength={100} className="min-h-11 w-full rounded-lg border bg-white px-3" /></label>
        <label>Date<input ref={dateInput} aria-invalid={invalid === "date"} type="date" className="min-h-11 w-full rounded-lg border bg-white px-3" /></label>
        <label>Start time ({TIME_LABEL})<input ref={timeInput} aria-invalid={invalid === "time"} type="time" className="min-h-11 w-full rounded-lg border bg-white px-3" /></label>
      </fieldset>
      <div className="flex min-w-0 items-center gap-1">
        <button type="button" onClick={() => void save()} disabled={busy} className="min-h-11 rounded-lg bg-pulse-900 px-4 text-white disabled:opacity-50">{busy ? "Saving…" : "Save service"}</button>
        <PulseHint label="Save service">Check the date and Lagos time. Saving adds one shared calendar entry. Future services appear in reports on the service date.</PulseHint>
      </div>
    </div>}
    <p role="status" className="text-sm">{notice}</p>
  </div>;
}
