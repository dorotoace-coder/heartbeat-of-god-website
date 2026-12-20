'use client';
import WorkerArrivals from "./WorkerArrivals";
import PulseHint from "./PulseHint";
import { useState } from 'react';
import Link from 'next/link';
import { workerActions, dutyLink } from '@/lib/preparation/model';
import { usePreparationSnapshot } from './usePreparationSnapshot';
import { button, dateLabel } from './preparationShared';
import NewcomerReview from "./NewcomerReview";
import NewcomerNextAction from './NewcomerNextAction';
import { TIME_LABEL } from "@/lib/pulse/labels";
import { serviceOtherPlaces } from "@/lib/pulse/time";

export default function MyNextAction() {
  const {state,loading,busy,error,message,refresh,respond} = usePreparationSnapshot();
  const [newcomerRefresh, setNewcomerRefresh] = useState(0);
  const actions = state ? workerActions(state) : [], next = actions[0];
  return <section aria-labelledby="my-action-heading" className="min-w-0 rounded-3xl border border-pulse-100 bg-white p-5 text-slate-950 shadow-sm sm:p-7">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-1">
        <h2 id="my-action-heading" className="text-2xl font-semibold text-pulse-950">My next action</h2>
        <PulseHint label="My next action">Read the duty and date. Tell us if you can serve.</PulseHint>
      </div>
      <button data-h-step="Refresh to see changes after a worker or leader responds." type="button" disabled={busy || loading} onClick={() => { void refresh(); setNewcomerRefresh(n => n + 1); }} className={button}>Refresh</button>
    </div>
    <p role="status" className="mt-3 text-sm">{message}</p>
    {loading ? <p role="status">Loading your tasks…</p> : error ? <p role="alert">{error}</p> : next ? <div className="mt-3 space-y-3">
      <p className="text-sm text-slate-600">{next.plan.title} · {new Date(next.plan.service_date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })} · {next.plan.service_time.slice(0,5)} {TIME_LABEL}
        <span className="block text-xs text-slate-500">{serviceOtherPlaces(next.plan.service_date, next.plan.service_time)}</span></p>
      <h3 className="break-words text-xl font-semibold">{next.task.title}</h3>
      <p className="font-medium text-pulse-900">{next.text}</p>
      <p className="text-sm">Due {dateLabel(next.task.due_at)}</p>
      {next.task.arrival_at && <p className="text-sm">Arrive {dateLabel(next.task.arrival_at)}</p>}
      {next.kind === 'reply' ? <div className="flex flex-wrap gap-3">
        <button data-h-task="duty" data-h-step="Check the date and duty. Tell us if you can serve." type="button" disabled={busy} className={`${button} bg-pulse-950 text-white`} onClick={() => void respond(next.task,'accepted')}>I can serve</button>
        <button type="button" disabled={busy} className={button} onClick={() => void respond(next.task,'declined')}>I can’t serve</button>
      </div> : <Link className={`${button} inline-flex items-center`} href={dutyLink(next.plan.id,next.task.id)}>{next.kind === 'receipt' ? 'Submit receipt' : 'Open my duty'}</Link>}
      {actions.length > 1 && <p className="text-sm text-slate-600">{actions.length - 1} more {actions.length === 2 ? 'duty' : 'duties'}. Tap All my service duties.</p>}
    </div> : !error && !loading ? <p className="mt-3">You have no duties to answer right now.</p> : null}
    <WorkerArrivals key={newcomerRefresh} />
    <NewcomerNextAction refreshKey={newcomerRefresh} />
    <NewcomerReview refreshKey={newcomerRefresh} />
    <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-pulse-900">
      <Link href="/admin?view=department-reports" className="inline-flex min-h-11 items-center underline">My department reports</Link>
      <Link href="/admin?view=absences" className="inline-flex min-h-11 items-center underline">I can’t make it</Link>
      <Link href="/admin?view=preparation" className="inline-flex min-h-11 items-center underline">All my service duties</Link>
      <Link href="/admin?view=training" className="inline-flex min-h-11 items-center underline">My training</Link>
    </div>
    <p className="mt-2 text-xs text-slate-500">All times are {TIME_LABEL}.</p>
  </section>;
}
