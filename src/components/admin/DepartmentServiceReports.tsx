'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import DepartmentReportSchedule from "./DepartmentReportSchedule";
import { button } from './preparationShared';

type Template = { id: string; name: string; check: string; count?: string; extra?: string; notes: string };
type Answers = { check: boolean; extra?: boolean; count?: number; notes?: string };
type Report = {
  service: string; title: string; date: string; time: string; department: string; reporter: string;
  available: boolean; submitted: string | null; answers: Answers | null;
};
type State = { lead: boolean; catalog: Template[]; reports: Report[] };
const field = 'mt-1 block min-h-11 w-full rounded-xl border border-pulse-200 bg-white p-2';
const deadline = (date: string, time: string) => Date.parse(`${date}T${time.slice(0,5)}:00+01:00`) + 86_400_000;
const answer = (value: boolean | undefined) => value === undefined ? '—' : value ? 'Yes' : 'No';

export default function DepartmentServiceReports({ service }: { service?: string }) {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const [remove, setRemove] = useState<string | null>(null);
  const lock = useRef(false);
  const serviceArgs = service ? { p_service: service } : {};

  useEffect(() => {
    let current = true;
    void supabase.rpc('department_service_reports', service ? { p_service: service } : {}).then(result => {
      if (!current) return;
      if (result.error) setError('Department reports could not load. Refresh to try again.');
      else setState(result.data);
    });
    return () => { current = false; };
  }, [service, revision]);

  async function save(args: Record<string, string | Answers>, success: string, form?: HTMLFormElement) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await supabase.rpc('save_department_service_report', { ...serviceArgs, ...args });
      if (result.error) {
        setError(result.error.code === 'P0001' ? result.error.message : 'The change could not be saved. Check your assignment and try again.');
        return;
      }
      form?.reset();
      setRemove(null);
      setMessage(success);
      setRevision(value => value + 1);
    } catch {
      setError('Connection interrupted. Refresh to check whether the change was saved.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    void save({ p_action: 'assign', p_department: String(data.get('department')), p_email: String(data.get('email')) },
      'Department reporter saved.', form);
  }

  function submit(event: FormEvent<HTMLFormElement>, report: Report) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const count = data.get('count');
    const extra = data.get('extra');
    const notes = String(data.get('notes') ?? '').trim();
    const answers: Answers = { check: data.get('check') === 'yes' };
    if (count) answers.count = Number(count);
    if (extra) answers.extra = extra === 'yes';
    if (notes) answers.notes = notes;
    void save({ p_action: 'submit', p_service: report.service, p_department: report.department, p_answers: answers }, 'Department report submitted.');
  }

  const reports = state?.reports ?? [];
  const submitted = reports.filter(report => report.submitted).length;
  const overdue = reports.filter(report => !report.submitted && deadline(report.date, report.time) < now).length;
  return <section className="min-w-0 space-y-4 rounded-2xl border border-pulse-100 bg-white p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-semibold text-pulse-950">Department reports</h2>
      {service ? <button type="button" className={button} disabled={busy} onClick={() => { setError(''); setRevision(value => value + 1); }}>Refresh reports</button>
        : <Link href="/admin?view=next-action" className="underline">My next action</Link>}
    </div>
    {error && <p role="alert" className="text-red-800">{error}</p>}
    {message && <p role="status">{message}</p>}
    {!state && !error && <p role="status">Loading department reports…</p>}
    {state && (service
      ? <p>{reports.length ? `${submitted} submitted · ${reports.length - submitted} outstanding${overdue ? ` · ${overdue} overdue` : ''}` : 'No departments are expected to report for this service yet.'}</p>
      : !reports.length && <p>No department reports are assigned to you.</p>)}
    {state?.lead && !service && <DepartmentReportSchedule />}
    {state?.lead && service && <details>
      <summary className="min-h-11 cursor-pointer py-2 font-semibold">Set an expected department and reporter</summary>
      <form onSubmit={assign}>
        <fieldset disabled={busy} className="space-y-3">
          <label className="block">Department<select className={field} name="department" required>
            <option value="">Choose a department</option>
            {state.catalog.filter(template => !reports.some(report => report.department === template.id && report.submitted)).map(template =>
              <option value={template.id} key={template.id}>{template.name}</option>)}
          </select></label>
          <label className="block">Reporter’s Pulse OS login email<input className={field} name="email" type="email" required /></label>
          <button className={button}>Save reporter</button>
        </fieldset>
      </form>
    </details>}
    {state?.lead && service && <Link className="inline-flex min-h-11 items-center underline" href="/admin?view=department-reports">Manage recurring reporters</Link>}
    {[...reports.filter(report => !report.submitted), ...reports.filter(report => report.submitted)].map(report => {
      const template = state?.catalog.find(item => item.id === report.department);
      if (!template) return null;
      return <article className="space-y-3 rounded-xl border p-4" key={`${report.service}:${report.department}`}>
        <h3 className="font-semibold">{template.name}</h3>
        {!service && <p className="text-sm break-words">{report.title} · {report.date} · {report.time.slice(0, 5)} WAT</p>}
        <p className="text-sm">{report.submitted ? 'Submitted' : deadline(report.date, report.time) < now ? 'Overdue' : 'Outstanding'}{service && ` · ${report.reporter}`}</p>
        {report.answers ? <details>
          <summary className="min-h-11 cursor-pointer py-2 underline">Read report</summary>
          <dl className="space-y-2 text-sm">
            <div><dt>{template.check}</dt><dd className="font-medium">{answer(report.answers.check)}</dd></div>
            {template.extra && report.answers.extra !== undefined && <div><dt>{template.extra}</dt><dd className="font-medium">{answer(report.answers.extra)}</dd></div>}
            {template.count && report.answers.count !== undefined && <div><dt>{template.count}</dt><dd className="font-medium">{report.answers.count}</dd></div>}
            {template.id !== "prayer" && report.answers.notes && <div><dt>{template.notes}</dt><dd className="whitespace-pre-wrap break-words">{report.answers.notes}</dd></div>}
          </dl>
        </details> : !service && (report.available ? <form onSubmit={event => submit(event, report)}>
          <fieldset disabled={busy} className="space-y-3">
            <label className="block">{template.check}<select className={field} name="check" required>
              <option value="">Choose</option><option value="yes">Yes</option><option value="no">No</option>
            </select></label>
            {template.extra && <label className="block">{template.extra}<select className={field} name="extra">
              <option value="">Skip</option><option value="yes">Yes</option><option value="no">No</option>
            </select></label>}
            {template.count && <label className="block">{template.count}<input className={field} name="count" type="number" min="0" max="999999" step="1" /></label>}
            <p className="text-sm">You, the duty pastor and the Lead Pastor can see this report.</p>
            {template.id !== "prayer" && <label className="block">{template.notes}<textarea className={field} name="notes" maxLength={400} rows={2} /></label>}
            <p className="text-sm text-slate-600">Keep notes operational. Use your restricted workspace for personal, incident or financial details.</p>
            <button className={button}>Submit report</button>
          </fieldset>
        </form> : <p className="text-sm">You can submit once this service starts.</p>)}
        {service && state?.lead && !report.submitted && (remove === report.department ? <div className="flex flex-wrap gap-2">
          <p className="w-full text-sm">Remove this outstanding report from the checklist?</p>
          <button className={button} disabled={busy} type="button" onClick={() => void save({ p_action: 'remove', p_department: report.department }, 'Department removed from this service.')}>Confirm removal</button>
          <button className={button} type="button" onClick={() => setRemove(null)}>Keep department</button>
        </div> : <button className={button} disabled={busy} type="button" onClick={() => setRemove(report.department)}>Remove expectation</button>)}
      </article>;
    })}
  </section>;
}
