'use client';
import { useState } from 'react';
import Link from 'next/link';
import { workerActions, dutyLink } from '@/lib/preparation/model';
import { usePreparationSnapshot } from './usePreparationSnapshot';
import { button, dateLabel } from './preparationShared';
import NewcomerNextAction from './NewcomerNextAction';

export default function MyNextAction() {
  const {state,loading,busy,error,message,refresh,respond} = usePreparationSnapshot();
  const [newcomerRefresh, setNewcomerRefresh] = useState(0);
  const actions = state ? workerActions(state) : [], next = actions[0];
  return <section aria-labelledby="my-action-heading" className="min-w-0 rounded-3xl border border-purple-100 bg-white p-5 text-slate-950 shadow-sm sm:p-7">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="my-action-heading" className="text-2xl font-semibold text-purple-950">My next action</h2>
      <button type="button" disabled={busy || loading} onClick={() => { void refresh(); setNewcomerRefresh(n => n + 1); }} className={button}>Refresh</button>
    </div>
    <p role="status" className="mt-3 text-sm">{message}</p>
    <NewcomerNextAction refreshKey={newcomerRefresh} />
    {loading ? <p role="status">Loading your tasks…</p> : error ? <p role="alert">{error}</p> : next ? <div className="mt-3 space-y-3">
      <p className="text-sm text-slate-600">{next.plan.title} · {next.plan.service_date} · {next.plan.service_time.slice(0,5)} WAT</p>
      <h3 className="break-words text-xl font-semibold">{next.task.title}</h3>
      <p className="font-medium text-purple-900">{next.text}</p>
      <p className="text-sm">Due {dateLabel(next.task.due_at)}</p>
      {next.task.arrival_at && <p className="text-sm">Arrive {dateLabel(next.task.arrival_at)}</p>}
      {next.kind === 'reply' ? <div className="flex flex-wrap gap-3">
        <button type="button" disabled={busy} className={`${button} bg-purple-950 text-white`} onClick={() => void respond(next.task,'accepted')}>I’m available</button>
        <button type="button" disabled={busy} className={button} onClick={() => void respond(next.task,'declined')}>I need cover</button>
      </div> : <Link className={`${button} inline-flex items-center`} href={dutyLink(next.plan.id,next.task.id)}>{next.kind === 'receipt' ? 'Submit receipt' : 'Open my duty'}</Link>}
      {actions.length > 1 && <p className="text-sm text-slate-600">{actions.length - 1} more assigned {actions.length === 2 ? 'duty' : 'duties'} in your service board.</p>}
    </div> : !error && !loading ? <p className="mt-3">No service tasks need action from you right now.</p> : null}
    <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-purple-900">
      <Link href="/admin?view=preparation" className="inline-flex min-h-11 items-center underline">All my service duties</Link>
      <Link href="/admin?view=training" className="inline-flex min-h-11 items-center underline">My assigned training</Link>
    </div>
    <p className="mt-2 text-xs text-slate-500">Availability confirms your duty, not church attendance. All times are Lagos time (WAT).</p>
  </section>;
}
