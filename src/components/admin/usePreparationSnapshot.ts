'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadPreparation, savePreparation } from '@/lib/preparation/repository';
import type { Duty, PreparationState } from '@/lib/preparation/model';

export function usePreparationSnapshot() {
  const [state, setState] = useState<PreparationState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [now, setNow] = useState(0);
  const current = useRef(0), saving = useRef(false), mounted = useRef(false);
  const retry = useRef<{signature: string; request: string} | null>(null);
  const refresh = useCallback(async () => {
    const generation = ++current.current;
    setLoading(true); setError(''); setState(null);
    try {
      const data = await loadPreparation();
      if (generation === current.current) { setState(data); setNow(Date.now()); }
    } catch {
      if (generation === current.current) setError('Your tasks could not load. Please try again.');
    } finally { if (generation === current.current) setLoading(false); }
  }, []);
  const invalidate = useCallback(() => { ++current.current; mounted.current = false; }, []);
  useEffect(() => {
    mounted.current = true;
    const timer = setTimeout(() => void refresh(), 0);
    return () => { clearTimeout(timer); invalidate(); };
  }, [refresh, invalidate]);
  async function respond(task: Duty, response: 'accepted' | 'declined') {
    if (saving.current || loading || !state) return;
    saving.current = true; setBusy(true); setMessage('Saving…');
    const generation = current.current;
    const args = {p_action:'respond',p_service:task.service_id,p_target:task.id,p_version:task.version,p_body:{response}};
    const signature = JSON.stringify(args);
    if (retry.current?.signature !== signature) retry.current = {signature,request:crypto.randomUUID()};
    try {
      await savePreparation(args, retry.current.request);
      if (generation !== current.current) return;
      retry.current = null;
      setMessage(response === 'accepted' ? 'Thank you. Your availability is saved.' : 'Your request for cover is saved for your coordinator.');
      await refresh();
    } catch (e) {
      if (generation === current.current) setMessage(e instanceof Error ? e.message : 'The save could not be confirmed. Please retry.');
    } finally { saving.current = false; if (mounted.current) setBusy(false); }
  }
  return {state,loading,busy,error,message,now,refresh,respond};
}
