"use client";
import AddService from "./AddService";
import { workspaceBrand } from "@/lib/workspace-brand";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { TIME_LABEL } from "@/lib/pulse/labels";

export type PulseService = { id: string; title: string; service_date: string; service_time: string; recorded?: boolean };

export default function ServiceSelector({ value, onChange, exclude, headcount = false, label = "Service", required = true }: {
  value: PulseService | null;
  onChange: (service: PulseService | null) => void;
  headcount?: boolean;
  exclude?: (service: PulseService) => boolean;
  label?: string;
  required?: boolean;
}) {
  const [services, setServices] = useState<PulseService[] | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState(false);

  useEffect(() => {
    let disposed = false;
    async function load() {
      const result = await supabase.rpc("shared_service_choices");
      if (disposed) return;
      if (result.error) setError(true);
      else setServices((result.data ?? []).map((service: PulseService) => ({ ...service, recorded: headcount && service.recorded })));
    }
    void load().catch(() => { if (!disposed) setError(true); });
    return () => { disposed = true; };
  }, [headcount, attempt]);

  if (error) return <p role="alert">The service list could not load. <button type="button" className="underline" onClick={() => { setError(false); setServices(null); setAttempt(n => n + 1); }}>Try again</button></p>;
  if (services === null) return <p role="status">Loading services…</p>;
  const choices = exclude ? services.filter((service) => !exclude(service)) : services;


  return (
    <div className="col-span-full space-y-2"><label className="block text-sm font-semibold">
      {label}
      <select data-h-task="service" data-h-step="Choose the service by date and time. Check for an existing record first." required={required} value={value?.id ?? ""} onChange={(event) =>
        onChange(choices.find((service) => service.id === event.target.value) ?? null)}
        className="mt-1 min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 text-slate-950">
        <option value="">Choose a {workspaceBrand.location} service</option>
        {choices.map((service) => <option key={service.id} value={service.id}>
          {service.service_date} · {service.service_time.slice(0, 5)} {TIME_LABEL} · {service.title}{service.recorded ? " · Already saved" : ""}
        </option>)}
      </select>
    </label>
    {!choices.length && <p role="status">No services are listed yet. Add the missing service below.</p>}
    <AddService onSaved={service => { setAttempt(n => n + 1); if (service.service_date <= new Intl.DateTimeFormat("en-CA", {timeZone:"Africa/Lagos",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())) onChange(services.find(item => item.id === service.id) ?? service); }} />
    </div>
  );
}
