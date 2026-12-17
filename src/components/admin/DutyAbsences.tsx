'use client';

import { focusHomeTarget } from "./HomeAction";
import { AccountField } from "./PersonPicker";
import PulseHint from "./PulseHint";
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { button } from './preparationShared';

const reasons = { sick: 'Sick', travel: 'Travelling', work: 'Work', family: 'Family', emergency: 'Emergency', other: 'Other' };
const coverLabels = { cancelled: 'Cancelled', covered: 'Cover confirmed', accepted: 'Accepted · confirm cover', waiting: 'Waiting for a reply', needed: 'Needs cover' };
type Service = { id: string; title: string; date: string; time: string };
type Cover = { id: string; title: string; status: keyof typeof coverLabels; replacement: string | null; funded: boolean };
type Notice = {
  id: string; serviceId: string; service: string; date: string; worker: string; mine: boolean;
  leader: string | null; acknowledged: boolean; overdue: boolean; manage: boolean;
  reason: keyof typeof reasons | null; duties: Cover[];
};
type Inbox = { lead: boolean; services: Service[]; notices: Notice[] };
const field = 'mt-1 block min-h-11 w-full rounded-xl border border-pulse-200 bg-white p-2';

export default function DutyAbsences({ serviceId }: { serviceId?: string }) {
  const [state, setState] = useState<Inbox | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void supabase.rpc('duty_absences').then(result => {
      if (!active) return;
      if (result.error) setError('Absences could not load. Refresh the page to try again.');
      else setState(result.data);
    });
    return () => { active = false; };
  }, []);

  async function save(rpc: string, args: Record<string, string>, success: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await supabase.rpc(rpc, args);
      if (result.error) {
        setError(result.error.code === 'P0001' ? result.error.message : 'The change could not be saved. Refresh and try again.');
        return;
      }
      setMessage(success);
      const updated = await supabase.rpc('duty_absences');
      if (updated.error) setError('Saved. Refresh the page to see the latest status.');
      else setState(updated.data);
    } catch {
      setError('The connection was interrupted. Refresh to check whether the change was saved.');
    } finally {
      setBusy(false);
    }
  }

  function act(action: string, id: string, success: string, value?: string, task?: string) {
    void save('duty_absence_action', { p_action: action, p_id: id, ...(value && { p_value: value }), ...(task && { p_task: task }) }, success);
  }

  function sendNotice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    act('notice', String(data.get('service')), 'Notice recorded. You can check acknowledgment and cover below.', String(data.get('reason')));
  }

  const notices = state?.notices.filter(notice => !serviceId || notice.serviceId === serviceId) ?? [];
  const attention = notices.filter(notice => !notice.acknowledged || notice.duties.some(duty => !['covered', 'cancelled'].includes(duty.status)));
  return <section className="min-w-0 space-y-4 rounded-2xl border border-pulse-100 bg-white p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-1">
        <h2 className="text-xl font-semibold text-pulse-950">Absences and cover</h2>
        <PulseHint label="Absences and cover">Send your notice as soon as you know. Check back to see whether someone has confirmed cover.</PulseHint>
      </div>
      {!serviceId && <Link href="/admin?view=next-action" className="underline">My next action</Link>}
    </div>
    {error && <p role="alert" className="text-red-800">{error}</p>}
    {message && <p role="status">{message}</p>}
    {!state && !error && <p role="status">Loading absences…</p>}
    {state && !serviceId && !!state.services.length && <form onSubmit={sendNotice} className="space-y-3">
      <fieldset disabled={busy} className="space-y-3">
        <legend className="font-semibold">I can’t make it</legend>
        <label className="block">Service
          <select data-h-task="absence" data-h-step="Choose the service you will miss." className={field} name="service" required>
            <option value="">Choose a service</option>
            {state.services.map(service => <option key={service.id} value={service.id}>{service.date} · {service.time.slice(0, 5)} WAT · {service.title}</option>)}
          </select>
        </label>
        <label className="block">Reason
          <select data-h-step="Choose the closest reason. Keep personal details private." className={field} name="reason" required>
            <option value="">Choose a reason</option>
            {Object.entries(reasons).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <button data-h-step="Send only when ready. Check the acknowledgement and cover status afterwards." className={button}>Send notice</button>
      </fieldset>
    </form>}
    {state?.lead && !serviceId && <details>
      <summary className="min-h-11 cursor-pointer py-2 font-semibold">Set a worker’s department leader</summary>
      <form onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        if (!data.get('leader') && !window.confirm('Remove the department leader for this worker?')) return;
        void save('set_duty_absence_leader', { p_worker_email: String(data.get('worker')), p_leader_email: String(data.get('leader')) }, data.get('leader') ? 'Department leader saved.' : 'Department leader removed.');
      }}>
        <fieldset disabled={busy} className="space-y-3">
          <AccountField name="worker" label="Worker" fieldClass={field}/>
          <AccountField name="leader" label="Department leader" fieldClass={field} required={false} hint="(leave blank to remove)"/>
          <button className={button}>Save department leader</button>
        </fieldset>
      </form>
    </details>}
    {!!attention.length && <p className="font-semibold">{attention.length} {attention.length === 1 ? 'notice needs' : 'notices need'} attention</p>}
    {state && !notices.length && <p>No absence notices{serviceId ? ' for this service' : ' to show'}. {!serviceId && !state.services.length && 'You can give notice when you have an upcoming duty.'}</p>}
    {[...attention, ...notices.filter(notice => !attention.includes(notice))].map(notice => <article ref={focusHomeTarget} tabIndex={-1} id={`notice-${notice.id}`} key={notice.id} className="space-y-3 rounded-xl border p-4">
      <h3 className="break-words font-semibold">{notice.mine ? 'Your notice' : notice.worker} · {notice.service}</h3>
      <p className="text-sm">{notice.date} · {notice.acknowledged ? 'Acknowledged' : notice.overdue ? 'Acknowledgment overdue' : 'Awaiting acknowledgment'}
        {notice.leader ? ` · ${notice.leader}` : ' · No department leader assigned'}</p>
      {notice.reason && <p className="text-sm">Reason · {reasons[notice.reason]}</p>}
      {notice.manage && !notice.acknowledged && <button className={button} disabled={busy}
        onClick={() => act('acknowledge', notice.id, 'Notice acknowledged.')}>Acknowledge notice</button>}
      {!notice.duties.length && <p className="text-sm">No primary duties need cover for this notice.</p>}
      {notice.duties.map(duty => <div key={duty.id} className="space-y-2 border-t pt-3">
        <p className="break-words font-medium">{duty.title}</p>
        <p className="text-sm">{coverLabels[duty.status]}{duty.replacement && ` · ${duty.replacement}`}</p>
        {notice.manage && !['covered', 'cancelled'].includes(duty.status) && (duty.funded
          ? <p className="text-sm">Ask the coordinator to resolve the advance before changing cover.</p>
          : duty.status === 'accepted'
            ? <button className={button} disabled={busy} onClick={() => act('confirm', notice.id, 'Cover confirmed.', undefined, duty.id)}>Confirm cover</button>
            : <form onSubmit={event => {
              event.preventDefault();
              const form = event.currentTarget;
              act('invite', notice.id, 'Cover requested in the worker’s My next action.', String(new FormData(form).get('backup')), duty.id);
            }}>
              <fieldset disabled={busy} className="space-y-2">
                <AccountField name="backup" label="Replacement worker" fieldClass={field}/>
                <button className={button}>Request cover</button>
              </fieldset>
            </form>)}
      </div>)}
    </article>)}
  </section>;
}
