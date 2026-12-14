'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { button } from './preparationShared';

type Choice = { id: string; name: string };
type Rule = { event: string; name: string; department: string; reporter: string; active: boolean };
type Schedule = { events: Choice[]; catalog: Choice[]; rules: Rule[] };
const field = 'mt-1 block min-h-11 w-full rounded-xl border border-pulse-200 bg-white p-2';

export default function DepartmentReportSchedule() {
  const [state, setState] = useState<Schedule | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [stopping, setStopping] = useState('');

  useEffect(() => {
    let active = true;
    void supabase.rpc('department_report_schedule').then(result => {
      if (!active) return;
      if (result.error) setError('The recurring schedule could not load. Refresh to try again.');
      else setState(result.data);
    });
    return () => { active = false; };
  }, [revision]);

  async function save(event: string, department: string, email: string | null, form?: HTMLFormElement) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await supabase.rpc('save_department_report_rule', { p_event: event, p_department: department, p_email: email });
      if (result.error) {
        setError(result.error.code === 'P0001' || result.error.code === '22023'
          ? result.error.message : 'The schedule could not be saved. Refresh and try again.');
        return;
      }
      form?.reset();
      setStopping('');
      setMessage(email ? 'Recurring reporter saved.' : 'Automatic assignments stopped for this department.');
      setRevision(value => value + 1);
    } catch {
      setError('Connection interrupted. Refresh to check whether the change was saved.');
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    void save(String(data.get('event')), String(data.get('department')), String(data.get('email')), form);
  }

  return <details className="rounded-xl border border-pulse-100 p-4">
    <summary className="min-h-11 cursor-pointer py-2 font-semibold">Set up recurring department reports</summary>
    <p className="text-sm text-slate-700">Choose the usual reporter once for each weekly service. Pulse creates new assignments automatically. Changes apply to new assignments. Use Service reports to change a specific assignment.</p>
    {error && <p className="mt-2 text-red-800" role="alert">{error}</p>}
    {message && <p className="mt-2" role="status">{message}</p>}
    {!state && !error && <p role="status">Loading recurring services…</p>}
    {state && <div className="mt-3 space-y-4">
      {state.events.length ? <form onSubmit={submit}>
        <fieldset disabled={busy} className="space-y-3">
          <label className="block">Weekly service<select className={field} name="event" required>
            <option value="">Choose a weekly service</option>
            {state.events.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}
          </select></label>
          <label className="block">Department<select className={field} name="department" required>
            <option value="">Choose a department</option>
            {state.catalog.map(department => <option key={department.id} value={department.id}>{department.name}</option>)}
          </select></label>
          <label className="block">Reporter’s Pulse OS login email<input className={field} name="email" type="email" required /></label>
          <button className={button}>Save recurring reporter</button>
        </fieldset>
      </form> : <p>No weekly services are enabled in the shared calendar.</p>}
      {state.rules.map(rule => {
        const id = `${rule.event}:${rule.department}`;
        return <div key={id} className="space-y-2 border-t pt-3">
          <p className="break-words">{rule.name} · {state.catalog.find(item => item.id === rule.department)?.name} · {rule.reporter}{!rule.active && ' · Schedule paused'}</p>
          {stopping === id ? <div className="flex flex-wrap gap-2">
            <button type="button" className={button} disabled={busy} onClick={() => void save(rule.event, rule.department, null)}>Confirm stop</button>
            <button type="button" className={button} onClick={() => setStopping('')}>Keep schedule</button>
          </div> : <button type="button" className={button} disabled={busy} onClick={() => setStopping(id)}>Stop new assignments</button>}
        </div>;
      })}
    </div>}
  </details>;
}
