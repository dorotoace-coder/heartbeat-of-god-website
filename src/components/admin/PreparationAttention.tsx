'use client';
import Link from 'next/link';
import { pastorAttention, dutyLink } from '@/lib/preparation/model';
import { usePreparationSnapshot } from './usePreparationSnapshot';
import { button } from './preparationShared';
import { TIME_LABEL } from "@/lib/pulse/labels";
import { serviceOtherPlaces } from "@/lib/pulse/time";
export default function PreparationAttention() {
  const {state,loading,error,now,refresh} = usePreparationSnapshot();
  const services = state ? pastorAttention(state,now) : [];
  if (state && !state.lead) return null;
  return <section aria-labelledby="service-attention-heading" className="min-w-0 rounded-3xl border border-purple-100 bg-white p-5 text-slate-950 shadow-sm sm:p-7">
    <div className="flex flex-wrap items-center justify-between gap-3"><div>
      <p className="text-xs font-bold uppercase tracking-widest text-purple-700">Service preparation</p>
      <h2 id="service-attention-heading" className="mt-1 text-2xl font-semibold text-purple-950">Needs attention</h2>
    </div><button className={button} disabled={loading} onClick={() => void refresh()}>Refresh services</button></div>
    {loading ? <p role="status" className="mt-4">Checking service duties…</p> : error ? <p role="alert" className="mt-4">{error}</p> : <>
      {!services.length && <p className="mt-4">No upcoming services or outstanding funding requests are visible.</p>}
      <ul className="mt-4 space-y-3">{services.slice(0,3).map(({plan,status,cover,overdue,blocked,waiting,funding}) => <li key={plan.id} className="rounded-2xl border border-purple-100 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="break-words font-semibold">{plan.title}</h3><span className="rounded-full bg-purple-50 px-3 py-1 text-sm font-semibold text-purple-950">{status}</span></div>
        <p className="mt-2 text-sm">{plan.service_date} · {plan.service_time.slice(0,5)} {TIME_LABEL}{plan.cancelled ? ' · Cancelled' : ''}</p>
        {!plan.cancelled && <p className="text-xs text-slate-600">{serviceOtherPlaces(plan.service_date, plan.service_time)}</p>}
        <ul className="mt-2 space-y-1 text-sm text-slate-700">
          {!plan.cancelled && !plan.coordinator && <li>Assign a coordinator.</li>}
          {plan.needs_review && !plan.cancelled && <li>The service time changed. Check it before workers continue.</li>}
          {cover.map(t => <li key={t.id}><Link className="inline-flex min-h-11 items-center underline" href={dutyLink(plan.id,t.id)}>Needs cover: {t.title} · {t.owner ?? 'Assigned worker'}</Link></li>)}
          {overdue.length > 0 && <li>{overdue.length} overdue {overdue.length === 1 ? 'duty' : 'duties'}.</li>}
          {blocked.length > 0 && <li>{blocked.length} blocked {blocked.length === 1 ? 'duty needs' : 'duties need'} help.</li>}
          {waiting.length > 0 && <li>{waiting.length} awaiting a worker’s response.</li>}
          {funding.length > 0 && <li>{funding.length} funding {funding.length === 1 ? 'request needs' : 'requests need'} follow-through.</li>}
          {status === 'Not started' && <li>Add the preparation duties.</li>}
          {status === 'Ready' && <li>All recorded duties are done and funding is settled.</li>}
          {status === 'Needs attention' && plan.coordinator && !plan.needs_review && !cover.length && !overdue.length && !blocked.length && !waiting.length && !funding.length && <li>Preparation is still in progress.</li>}
        </ul>
        <Link className="mt-3 inline-flex min-h-11 items-center font-semibold text-purple-900 underline" href={dutyLink(plan.id)}>Open service preparation →</Link>
      </li>)}</ul>
      {services.length > 3 && <p className="mt-3 text-sm">{services.length - 3} more services in the preparation board.</p>}
    </>}
    <p className="mt-4 text-xs text-slate-500">Based on the duties you can see. Ready means these duties are done, not that the whole service is ready.</p>
    <Link href="/admin?view=preparation" className="mt-2 inline-flex min-h-11 items-center font-semibold text-purple-900 underline">All service preparation</Link>
  </section>;
}
