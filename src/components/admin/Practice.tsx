"use client";

import { useEffect, useRef, useState } from "react";
import { exercises, stage, type Progress, type PracticeDepartment } from "@/lib/help/practice";
import { supabase } from "@/lib/supabase";

const primary = "min-h-11 rounded-xl bg-pulse-950 px-4 font-semibold text-white disabled:opacity-60";

export default function Practice({ department }: { department: PracticeDepartment }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [row, setRow] = useState<Progress | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const exercise = exercises[department];
  const assessing = !!row?.practised_at;

  useEffect(() => {
    if (dialog.current?.open) heading.current?.focus();
  }, [row, error]);

  async function send(action: "status" | "start" | "practice" | "assess", choices?: string[]) {
    if (busy) return;
    setBusy(true);
    setError("");
    setHint("");
    try {
      const response = await supabase.rpc("workspace_practice", {
        p_department: department, p_action: action, p_choices: choices ?? null, p_attempt: row?.attempts ?? 0,
      });
      if (response.error?.code === "42501") {
        setRow(null);
        setError("Practice requires a current worker assignment in this workspace.");
        return;
      }
      if (response.error || !response.data) throw new Error();
      const saved = response.data as Progress;
      setRow(saved);
      if (action === "practice" && !saved.practised_at) setHint(exercise.hint);
    } catch {
      setError("Unable to confirm your progress. Check your connection and reload your saved step.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" disabled={busy} className="min-h-11 rounded-xl px-3 font-semibold text-pulse-900 underline"
      onClick={() => { setRow(null); dialog.current?.showModal(); void send("status"); }}>
      Practise safely
    </button>
    <dialog ref={dialog} onClose={() => setRow(null)} aria-labelledby="practice-heading"
      className="m-auto max-h-[90dvh] w-[min(30rem,94vw)] overflow-y-auto rounded-2xl bg-white p-5 text-left text-slate-950 shadow-xl backdrop:bg-black/50">
      <header className="flex items-center justify-between gap-2">
        <h2 id="practice-heading" ref={heading} tabIndex={-1} className="text-xl font-semibold">{department} practice</h2>
        <button type="button" className="min-h-11 px-2 underline" onClick={() => dialog.current?.close()}>Close practice</button>
      </header>
      <p className="my-3 rounded-xl bg-pulse-50 p-3 text-sm">Sample exercise only. Your Lead Pastor can see your training progress and results. No ministry records will change.</p>
      {busy && <p role="status">Checking progress…</p>}
      {error ? <div role="alert">{error} <button type="button" className="min-h-11 underline" onClick={() => void send("status")}>Reload progress</button></div>
        : row && (row.completed_at ? <p role="status" className="font-semibold">Well done! You completed {department} practice and scored 2 out of 2.</p>
        : !row.started_at ? <>
          <p className="mb-4">Try a sample task, then answer two questions. Get both right to finish. You can try again.</p>
          <button type="button" className={primary} disabled={busy} onClick={() => void send("start")}>Start practice</button>
        </> : <form key={stage(row)+row.attempts} onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void send(assessing ? "assess" : "practice", [String(data.get("q0")), String(data.get("q1"))]);
        }}>
          <h3 className="font-semibold">{assessing ? "2 of 2 · Assessment" : "1 of 2 · Practice"}</h3>
          {!assessing && <p className="mt-2">{exercise.example}</p>}
          {row.attempts > 0 && <p role="status" className="mt-2 text-pulse-900">You scored {row.score} out of 2. Try again. {exercise.review}</p>}
          {hint && <p role="status" className="mt-2 text-pulse-900">Try again. {hint}</p>}
          {(assessing ? exercise.assessment : exercise.practice).map(([question,...options],i) =>
            <fieldset key={question} className="my-4" disabled={busy}>
              <legend className="font-semibold">{question}</legend>
              {options.map((option,j) => <label key={option} className="flex min-h-11 items-center gap-3">
                <input type="radio" name={"q"+i} required value={"abc"[j]} className="size-5 shrink-0 accent-pulse-900" />{option}
              </label>)}
            </fieldset>)}
          <button className={primary} disabled={busy}>{assessing ? "Check my answers" : "Check practice"}</button>
        </form>)}
    </dialog>
  </>;
}
