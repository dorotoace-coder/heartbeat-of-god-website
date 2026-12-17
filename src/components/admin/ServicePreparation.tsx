"use client";
import PulseHint from "./PulseHint";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import RepeatDuties from "./RepeatDuties";
import ServiceSeries from "./ServiceSeries";
import AddService from "./AddService";
import { PersonPicker, useStaffPeople } from "./PersonPicker";
import DutyCard from "./PreparationDutyCard";
import TaskForm from "./PreparationTaskForm";
import { loadPreparation, savePreparation } from "@/lib/preparation/repository";
import { counts, nextServiceId, preparationError, type PreparationState } from "@/lib/preparation/model";
import { field, button, type Run } from "./preparationShared";
import { TIME_LABEL } from "@/lib/pulse/labels";
import { serviceOtherPlaces } from "@/lib/pulse/time";
export default function ServicePreparation() {
  const requestedService = useSearchParams().get("service");
  const [state, setState] = useState<PreparationState | null>(null),
    [selected, setSelected] = useState(requestedService ?? ""),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true);
  const retry = useRef<{ signature: string; request: string } | null>(null);
  const [checkedAt,setCheckedAt] = useState(0);
  const mounted = useRef(true);
  const saving = useRef(false);
  const [feedback, setFeedback] = useState<{service: string; target: string; action: string} | null>(null);
  const staffPeople = useStaffPeople();
  const refresh = useCallback(async (day?: string, time?: string) => {
    setLoading(true);
    setError("");
    try {
      const next = await loadPreparation();
      if (mounted.current) {
        setCheckedAt(Date.now());
        setState(next);
        setSelected((old) =>
          next.services.find(s => s.service_date === day && s.service_time.slice(0,5) === time)?.id ?? (next.services.some((s) => s.id === old)
            ? old
            : nextServiceId(next.services, Date.now())),
        );
      }
    } catch (e) {
      if (mounted.current) {
        setState(null);
        setError(
          e instanceof Error
            ? e.message
            : "Service preparation could not load.",
        );
      }
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    mounted.current = true;
    const timer = setTimeout(() => void refresh(), 0);
    return () => {
      mounted.current = false;
      clearTimeout(timer);
    };
  }, [refresh]);
  useEffect(() => {
    if (loading || !state || !window.location.hash.startsWith("#duty-")) return;
    const target = document.getElementById(window.location.hash.slice(1));
    target?.focus({preventScroll: true});
    target?.scrollIntoView({block: "start", behavior: "instant"});
  }, [loading, selected, state]);
  const plan = state?.services.find((s) => s.id === selected);
  const run: Run = async (action, target, version, body) => {
    if (saving.current || !plan) return false;
    saving.current = true;
    setFeedback({service: plan.id, target, action});
    const args = {
        p_action: action,
        p_service: plan.id,
        p_target: target,
        p_version: version,
        p_body: body,
      },
      signature = JSON.stringify(args);
    if (retry.current?.signature !== signature)
      retry.current = { signature, request: crypto.randomUUID() };
    setBusy(true);
    setMessage(action === "plan" ? "Saving coordinator…" : "Saving…");
    try {
      await savePreparation(args, retry.current.request);
      setMessage(action === "plan" ? "Coordinator saved. Next, add a preparation duty below." : "Saved.");
      retry.current = null;
      await refresh();
      return true;
    } catch (e) {
      setMessage(preparationError(action, e));
      return false;
    } finally {
      saving.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const tasks = state?.tasks.filter((t) => t.service_id === selected) ?? [],
    summary = counts(tasks, plan?.cancelled);
  return (
    <section
      className="space-y-5 pb-28 text-slate-950"
      aria-labelledby="preparation-title"
    >
      <header>
        <div className="flex min-w-0 items-center gap-1">
          <h1
            id="preparation-title"
            className="text-3xl font-semibold text-pulse-950"
          >
            Service preparation
          </h1>
          <PulseHint label="Service preparation">Choose a service first. Check your duties and confirm whether you can serve.</PulseHint>
        </div>
        <p className="mt-2 text-slate-600">
          Your duties, deadlines and funding requests for the next service. All
          times are {TIME_LABEL}.
        </p>
      </header>
      <details className="rounded-2xl border border-pulse-100 bg-white p-4">
        <summary className="min-h-11 cursor-pointer font-semibold">
          How to prepare
        </summary>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
          <li>
            Choose your service. Then say “I can serve” or “I can’t serve”.
          </li>
          <li>Check your deadline and arrival time. Say early if you are stuck.</li>
          <li>
            Mark the duty done only after the work is complete. Submit receipts
            separately for Treasury review.
          </li>
        </ol>
        <p className="mt-3 text-sm text-slate-600">
          The coordinator arranges cover. Preparation does not mark church
          attendance or approve money.
        </p>
      </details>
      <p role="status" className="break-words text-sm">
        {message}
      </p>
      {loading ? (
        <p role="status">Loading service preparation…</p>
      ) : error ? (
        <div role="alert" className="rounded-2xl bg-amber-50 p-5">
          <p className="break-words">{error}</p>
          <button className={`${button} mt-3`} onClick={() => void refresh()}>
            Try loading again
          </button>
        </div>
      ) : (
        state && (
          <fieldset disabled={busy} className="min-w-0 space-y-5">
            <div className="flex flex-wrap items-end gap-3">
              <label data-h-step="Check the selected service date before reviewing duties." className="min-w-0 basis-full font-semibold sm:flex-1">
                Service
                <select
                  value={selected}
                  onChange={(e) => {
                    setSelected(e.target.value);
                    setMessage("");
                  }}
                  className={field}
                >
                  <option value="">Choose a service</option>
                  {state.services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.service_date} · {s.service_time.slice(0, 5)} {TIME_LABEL} ·{" "}
                      {s.title}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className={button}
                disabled={busy}
                onClick={() => void refresh()}
              >
                Refresh
              </button>
            </div>
            {!state.services.length && (
              <p className="rounded-2xl border bg-white p-5">
                No service duties are assigned to this account yet. Ask your
                service coordinator if you expected an assignment.
              </p>
            )}
            {state.lead && <ServiceSeries state={state} people={staffPeople}
              lock={value => { saving.current = value; setBusy(value); }}
              saved={async (day,time,count) => {
                setFeedback(null);
                setMessage(`Saved ${count} services. Coordinators can reply in My next action.`);
                await refresh(day, time);
              }} />}
            <AddService label="Add a missing service" onBusyChange={value => { saving.current = value; setBusy(value); }} onSaved={async (service) => {
              setSelected(service.id);
              setMessage(state.lead
                ? `Calendar service selected: ${service.title}. Next, set its coordinator below.`
                : `Calendar service saved: ${service.title}. Ask the Lead Pastor to appoint its coordinator. It appears in your preparation board once you are assigned.`);
              await refresh();
            }} />
            {plan && (
              <>
                <div className="rounded-2xl border border-pulse-100 bg-white p-5">
                  <h2 className="text-xl font-semibold text-pulse-950">
                    {plan.title}
                  </h2>
                  <p className="mt-1 text-sm">
                    {plan.service_date} · {plan.service_time.slice(0, 5)} {TIME_LABEL}
                  </p>
                  <p className="text-xs text-slate-600">
                    {serviceOtherPlaces(plan.service_date, plan.service_time)}
                  </p>
                  <p className="mt-3 font-semibold">
                    Coordinator: {plan.coordinator ?? "Not assigned"}
                  </p>
                  <p className="mt-2 text-sm">
                    {summary.done} of {summary.total} duties done ·{" "}
                    {summary.waiting} not accepted · {summary.blocked}{" "}
                    stuck · {summary.unsettled} funding requests unsettled
                  </p>
                  <p className="mt-2 text-sm text-slate-600">
                    Counts cover the duties you can see.
                  </p>
                </div>
                <RepeatDuties key={plan.id} state={state} plan={plan} now={checkedAt}
                  lock={value => { saving.current = value; setBusy(value); }}
                  saved={async count => {
                    setMessage(count === 1 ? "Duty assigned. The worker can now confirm." : count + " duties assigned. Workers can now confirm.");
                    await refresh();
                  }} />
                {state.lead && (
                  <details
                    open={!plan.version}
                    className="rounded-2xl border bg-white p-5"
                  >
                    <summary className="min-h-11 cursor-pointer font-semibold">
                      {plan.version
                        ? "Change service coordinator"
                        : "Set service coordinator"}
                    </summary>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const v = new FormData(e.currentTarget);
                        await run("plan", plan.id, plan.version, {
                          coordinator_email: v.get("email"),
                        });
                      }}
                      className="mt-3 grid gap-3"
                    >
                      <PersonPicker name="email" label="Service coordinator" people={staffPeople} fieldClass={field} />
                      <p className="text-sm text-slate-600">The coordinator needs a confirmed Pulse OS login.</p>
                      <div className="flex min-w-0 items-center gap-1">
                        <button disabled={busy} className={button}>
                          {busy ? "Saving coordinator…" : "Save coordinator"}
                        </button>
                        <PulseHint label="Save coordinator">This person coordinates preparation for the selected service. Add duties individually or use a matching checklist.</PulseHint>
                      </div>
                      {message && feedback?.action === "plan" && <p role="status" className="rounded-xl bg-pulse-50 p-3 text-sm">{message}</p>}
                    </form>
                  </details>
                )}
                {plan.cancelled ? (
                  <p role="alert" className="rounded-2xl bg-amber-50 p-5">
                    This preparation is cancelled. Existing funding records
                    remain available for settlement.
                  </p>
                ) : plan.needs_review ? (
                  <div role="alert" className="rounded-2xl bg-amber-50 p-5">
                    <p>
                      The service time changed. The coordinator must review
                      deadlines and ask workers to confirm again.
                    </p>
                    {plan.can_manage && (
                      <button
                        className={`${button} mt-3`}
                        disabled={busy}
                        onClick={() =>
                          void run("review_service", plan.id, plan.version, {})
                        }
                      >
                        Review service and reset confirmations
                      </button>
                    )}
                  </div>
                ) : null}
                {plan.version === 0 && <p className="rounded-2xl border border-pulse-100 bg-white p-5">Add duty will appear here after the coordinator is saved successfully.</p>}
                {plan.version > 0 &&
                  plan.can_manage &&
                  !plan.cancelled &&
                  !plan.needs_review && (
                    <details className="rounded-2xl border border-pulse-200 bg-white p-5">
                      <summary className="min-h-11 cursor-pointer font-semibold">
                        Add a preparation duty
                      </summary>
                      <TaskForm run={run} busy={busy} feedback={feedback?.service === selected && feedback.action === "save_task" && !tasks.some(t => t.id === feedback.target) ? message : ""} />
                    </details>
                  )}
                <div className="grid gap-5">
                  {tasks.map((t) => (
                    <DutyCard
                      key={`${t.id}:${t.version}`}
                      task={t}
                      plan={plan}
                      state={state}
                      run={run}
                      busy={busy}
                      refresh={refresh}
                      feedback={feedback?.service === selected && feedback.target === t.id ? message : ""}
                    />
                  ))}
                </div>
                {plan.version > 0 && !tasks.length && (
                  <p className="rounded-2xl border bg-white p-5">
                    No duties are listed for you in this service yet.
                  </p>
                )}
                {plan.version > 0 && plan.can_manage && !plan.cancelled && (
                  <details className="rounded-2xl border bg-white p-5">
                    <summary className="min-h-11 cursor-pointer font-semibold">
                      Cancel preparation
                    </summary>
                    <p className="my-3 text-sm">
                      Stops new duty responses and progress changes. Existing
                      financial records are kept.
                    </p>
                    <button
                      disabled={busy}
                      className={button}
                      onClick={() => {
                        if (window.confirm("Cancel this service preparation?"))
                          void run("cancel_plan", plan.id, plan.version, {});
                      }}
                    >
                      Cancel this preparation
                    </button>
                  </details>
                )}
              </>
            )}
          </fieldset>
        )
      )}
    </section>
  );
}
