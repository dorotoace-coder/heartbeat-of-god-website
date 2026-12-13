'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { button } from './preparationShared';

const reasons = { sick: 'Sick', travel: 'Travelling', work: 'Work shift', family: 'Family matter', transport: 'Transport', online: 'Watched online', conflict: 'Conflict', moved: 'Moved away', no_response: 'No response', other: 'Other' };
const field = 'mt-1 block min-h-11 w-full rounded-xl border border-pulse-200 bg-white p-2';

type Person = { id: string; name: string };
type Entry = Person & { reason: keyof typeof reasons | null; followup: string | null; worker: string | null; due: string | null; closure: string | null };
type State = { available: boolean; members: Person[]; workers: Person[]; entries: Entry[] };
type Flag = Person & { latest: string; previous: string };

export function MemberAbsenceFlags({ refreshKey }: { refreshKey: number }) {
  const [rows, setRows] = useState<Flag[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.rpc('member_absence_flags').then(({ data, error }) => {
      if (!active) return;
      setError(!!error);
      setRows(data);
    });
    return () => { active = false; };
  }, [refreshKey]);

  if (!rows && !error) return null;
  return <section className="mt-5 rounded-xl border border-pulse-100 p-4">
    <h3 className="font-semibold text-pulse-950">Two missed Sundays in a row</h3>
    {error ? <p role="alert">Missed-Sunday flags could not load. Use Refresh counts to try again.</p>
      : !rows?.length ? <p className="text-sm">No members flagged for the two most recent Sunday services.</p>
      : <ul className="mt-2 space-y-2">{rows.map(row => <li className="break-words" key={row.id}>
        <strong>{row.name}</strong> · {row.previous} and {row.latest}
      </li>)}</ul>}
    {!!rows?.length && <Link className="inline-flex min-h-11 items-center underline" href="/admin?view=followup&source=absentee">Open absentee follow-up</Link>}
  </section>;
}

export default function MemberAbsenceFollowup({ service }: { service: string }) {
  const [state, setState] = useState<State | null>(null);
  const [search, setSearch] = useState('');
  const [edit, setEdit] = useState<Entry | null>(null);
  const [worker, setWorker] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [correction, setCorrection] = useState<string | null>(null);
  const [loadedSearch, setLoadedSearch] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void supabase.rpc('member_absences', { p_service: service, p_search: search })
        .abortSignal(controller.signal).then(result => {
          if (!active) return;
          if (result.error) {
            setError('Absent regulars could not load. Refresh and try again.');
            return;
          }
          setLoadedSearch(search);
          setState(result.data);
        });
    }, search ? 200 : 0);
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [service, search, revision]);

  async function save(args: Record<string, string | boolean | null>, success: string) {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const { error } = await supabase.rpc('save_member_absence', { p_service: service, ...args });
      if (error) {
        setError(error.code === 'P0001' ? error.message : 'The change could not be saved. Refresh and try again.');
        return;
      }
      setEdit(null);
      setWorker('');
      setCorrection(null);
      setSearch('');
      setRevision(value => value + 1);
      setMessage(success);
    } catch {
      setError('Connection interrupted. Refresh to check whether the change was saved.');
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const member = edit?.id ?? String(values.get('member') ?? '');
    if (!member) return;
    void save({ p_person: member, p_reason: String(values.get('reason') || '') || null,
      p_worker: worker || null, p_permission: values.has('permission') },
    worker ? 'Absence saved and follow-up assigned.' : 'Absence recorded without a follow-up assignment.');
  }

  return <section className="space-y-4 rounded-2xl border border-pulse-100 bg-white p-4 sm:p-6">
    <h2 className="text-xl font-semibold text-pulse-950">Absent regulars</h2>
    {error && <p role="alert" className="text-red-800">{error}</p>}
    {message && <p role="status">{message}</p>}
    {!state && !error && <p role="status">Loading members…</p>}
    {state && !state.available && <p>You can record absences once this service has started.</p>}
    {state?.available && <form key={`${edit?.id ?? 'new'}:${revision}`} onSubmit={submit}>
      <fieldset disabled={busy} className="space-y-3">
        <legend className="mb-2 font-semibold">{edit ? `Assign follow-up for ${edit.name}` : 'Record a member’s absence'}</legend>
        {!edit && <>
          <label className="block">Find by name<input className={field} value={search} maxLength={80} onChange={event => setSearch(event.target.value)} /></label>
          <label className="block">Member<select className={field} key={loadedSearch} disabled={loadedSearch !== search} required name="member">
            <option value="">{loadedSearch !== search ? 'Searching…' : state.members.length ? 'Choose a reviewed member' : 'No matching reviewed members'}</option>
            {state.members.map(member => <option value={member.id} key={member.id}>{member.name}</option>)}
          </select></label>
        </>}
        <label className="block">Reason, if known<select className={field} name="reason" defaultValue={edit?.reason ?? ''}>
          <option value="">Unknown</option>
          {Object.entries(reasons).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label className="block">Assign follow-up<select className={field} value={worker} required={!!edit} onChange={event => setWorker(event.target.value)}>
          <option value="">{state.workers.length ? 'Record absence only' : 'No follow-up workers available'}</option>
          {state.workers.map(person => <option value={person.id} key={person.id}>{person.name}</option>)}
        </select></label>
        {worker && <label className="flex items-start gap-2"><input className="mt-1" type="checkbox" name="permission" required />The member has given permission to be contacted. Follow-up is due within three days.</label>}
        <button className={button} disabled={(!edit && (loadedSearch !== search || !state.members.length)) || (!!edit && !worker)}>Save absence</button>
        {edit && <button type="button" className={button} onClick={() => { setEdit(null); setWorker(''); }}>Cancel assignment</button>}
      </fieldset>
    </form>}
    {state?.entries.map(entry => <article className="space-y-2 border-t pt-3" key={entry.id}>
      <h3 className="break-words font-semibold">{entry.name}</h3>
      <p className="text-sm">{entry.reason ? reasons[entry.reason] : 'Reason unknown'} · {entry.closure ? 'Follow-up closed' : entry.worker ? `${entry.worker} · Due ${entry.due}` : 'No follow-up assigned'}</p>
      <div className="flex flex-wrap gap-2">
        {!entry.followup && <button className={button} disabled={busy} onClick={() => { setWorker(''); setEdit(entry); }}>Assign follow-up</button>}
        {correction === entry.id ? <>
          <span className="w-full text-sm">Remove this absence and close any open follow-up for it?</span>
          <button className={button} disabled={busy} onClick={() => void save({ p_person: entry.id, p_correct: true }, 'Absence corrected.')}>Confirm correction</button>
          <button className={button} disabled={busy} onClick={() => setCorrection(null)}>Keep absence</button>
        </> : <button className={button} disabled={busy} onClick={() => setCorrection(entry.id)}>Correct absence</button>}
      </div>
    </article>)}
  </section>;
}
