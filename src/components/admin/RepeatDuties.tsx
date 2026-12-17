"use client";

import { useRef, useState } from "react";
import {
  serviceStart,
  type Duty,
  type PreparationState,
  type ServicePlan,
} from "@/lib/preparation/model";
import { supabase } from "@/lib/supabase";
import { button, dateLabel } from "./preparationShared";
import PulseHint from "./PulseHint";

function matches(a: ServicePlan, b: ServicePlan) {
  return (
    a.title.trim().toLowerCase() === b.title.trim().toLowerCase() &&
    new Date(a.service_date).getUTCDay() ===
      new Date(b.service_date).getUTCDay()
  );
}

function shift(task: Duty, source: ServicePlan, target: ServicePlan) {
  const delta = serviceStart(target) - serviceStart(source);
  return {
    due: Date.parse(task.due_at) + delta,
    arrival: task.arrival_at ? Date.parse(task.arrival_at) + delta : null,
  };
}

type Props = {
  state: PreparationState;
  plan: ServicePlan;
  now: number;
  lock: (busy: boolean) => void;
  saved: (count: number) => Promise<void>;
};

export default function RepeatDuties(props: Props) {
  const { plan, state, now } = props;
  if (
    !plan.can_manage ||
    plan.cancelled ||
    plan.needs_review ||
    serviceStart(plan) <= now
  )
    return null;
  const options = state.services.filter(
    (s) => s.can_manage && !s.cancelled && !s.needs_review && matches(s, plan),
  );
  const sources = options
    .filter(
      (s) =>
        s.version &&
        s.service_date < plan.service_date &&
        state.tasks.some(
          (t) =>
            t.service_id === s.id && !t.coordinator_duty && !t.cancelled && t.response !== "declined",
        ),
    )
    .sort((a, b) => serviceStart(b) - serviceStart(a));
  if (!sources.length) return null;
  return (
    <details className="rounded-2xl border border-pulse-200 bg-white p-5">
      <summary
        className="min-h-11 cursor-pointer font-semibold"
        data-h-task="repeat"
        data-h-step="Review a matching service, choose the duties and check the new dates before saving."
      >
        Repeat a service checklist
      </summary>
      <Checklist
        {...props}
        sources={sources}
        later={options.filter((s) => s.service_date > plan.service_date)}
      />
    </details>
  );
}

function Checklist({
  state,
  plan,
  now,
  lock,
  saved,
  sources,
  later,
}: Props & { sources: ServicePlan[]; later: ServicePlan[] }) {
  const [from, setFrom] = useState(sources[0].id);
  const [extra, setExtra] = useState<string[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [error, setError] = useState("");
  const sending = useRef(false);
  const retry = useRef<{ key: string; request: string } | null>(null);
  const source = sources.find((s) => s.id === from) ?? sources[0];
  const dates = [plan, ...later.filter((s) => extra.includes(s.id))];
  const duties = state.tasks.filter(
    (t) =>
      t.service_id === source.id && !t.coordinator_duty && !t.cancelled && t.response !== "declined",
  );
  function conflict(task: Duty) {
    if (!task.owner || task.owner === "Assigned worker")
      return "Confirm this worker by name before repeating the duty.";
    if (
      task.backup_id &&
      task.backup_response !== "declined" &&
      (!task.backup || task.backup === "Assigned worker")
    )
      return "Confirm the backup by name before repeating the duty.";
    for (const date of dates) {
      if (
        state.tasks.some(
          (t) =>
            t.service_id === date.id &&
            t.owner_id === task.owner_id &&
            t.title.trim().toLowerCase() === task.title.trim().toLowerCase(),
        )
      )
        return "Already listed on " + date.service_date;
      const times = shift(task, source, date);
      if (times.due <= now || (times.arrival !== null && times.arrival <= now))
        return "Choose a new time using Add a preparation duty";
    }
    return "";
  }
  const chosen = duties.filter((t) => !excluded.includes(t.id) && !conflict(t));
  const count = chosen.length * dates.length;
  const missingCoordinator =
    dates.some((date) => !date.version) &&
    (!source.coordinator || source.coordinator === "Assigned worker");
  async function apply() {
    if (missingCoordinator || !count || sending.current) return;
    const args = {
      p_source: source.id,
      p_version: source.version,
      p_duties: chosen.map(({ id, version }) => ({ id, version })),
      p_dates: dates.map((s) => ({
        id: s.id,
        version: s.version,
        starts: new Date(serviceStart(s)).toISOString(),
      })),
    };
    const key = JSON.stringify(args);
    if (retry.current?.key !== key)
      retry.current = { key, request: crypto.randomUUID() };
    sending.current = true;
    lock(true);
    setError("");
    try {
      const result = await supabase
        .rpc("repeat_service_duties", {
          ...args,
          p_request: retry.current.request,
        })
        .abortSignal(AbortSignal.timeout(15000));
      if (result.error?.code === "P0001") return setError(result.error.message);
      if (result.error?.code === "42501")
        return setError("Your access changed. Refresh to check your services.");
      if (result.error || result.data !== count) throw Error();
      await saved(count);
    } catch {
      setError(
        "Save unconfirmed. Retry the same checklist or refresh to check what was saved.",
      );
    } finally {
      sending.current = false;
      lock(false);
    }
  }
  return (
    <div className="space-y-4 text-sm">
      <label className="block">
        Use duties from
        <select
          className="mt-1 block min-h-11 w-full rounded-xl border p-2"
          value={source.id}
          onChange={(e) => {
            setFrom(e.target.value);
            setExcluded([]);
            setError("");
          }}
        >
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.service_date} · {s.service_time.slice(0, 5)} WAT
            </option>
          ))}
        </select>
      </label>
      <p>
        Choose duties for {plan.service_date}. Cancelled duties and people who
        declined are left out. Everyone must confirm again. Notes, money and
        receipts stay with the original service.
      </p>
      {later.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer font-semibold">
            Include more dates ({extra.length} selected)
          </summary>
          {later.map((s) => (
            <label key={s.id} className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={extra.includes(s.id)}
                disabled={extra.length >= 11 && !extra.includes(s.id)}
                onChange={(e) => {
                  setExtra(
                    e.target.checked
                      ? [...extra, s.id]
                      : extra.filter((id) => id !== s.id),
                  );
                  setError("");
                }}
              />
              {s.service_date} · {s.service_time.slice(0, 5)} WAT
            </label>
          ))}
        </details>
      )}
      {duties.map((task) => {
        const reason = conflict(task);
        return (
          <label
            key={task.id}
            className="flex min-h-11 items-center gap-3 rounded-xl border p-3"
          >
            <input
              type="checkbox"
              disabled={!!reason}
              checked={!reason && !excluded.includes(task.id)}
              onChange={(e) => {
                setExcluded(
                  e.target.checked
                    ? excluded.filter((id) => id !== task.id)
                    : [...excluded, task.id],
                );
                setError("");
              }}
            />
            <span className="min-w-0 break-words">
              <strong>{task.title}</strong> · {task.owner ?? "Assigned worker"}
              {task.backup_id && task.backup_response !== "declined" && (
                <span className="block">
                  Backup · {task.backup ?? "Assigned backup"}
                </span>
              )}
              {reason && <span className="block">{reason}</span>}
            </span>
          </label>
        );
      })}
      {dates.map((date) => (
        <div className="break-words rounded-xl bg-pulse-50 p-3" key={date.id}>
          <p className="font-semibold">
            {date.service_date} · {date.service_time.slice(0, 5)} WAT
          </p>
          <p>
            {date.version ? "Keep coordinator" : "Appoint coordinator"} ·{" "}
            {date.version ? date.coordinator : source.coordinator}
          </p>
          {chosen.map((t) => {
            const { due, arrival } = shift(t, source, date);
            return (
              <p key={t.id} className="mt-2">
                {t.title} · Due {dateLabel(new Date(due).toISOString())}
                {arrival !== null && (
                  <span className="block">
                    Arrive {dateLabel(new Date(arrival).toISOString())}
                  </span>
                )}
              </p>
            );
          })}
        </div>
      ))}
      {missingCoordinator && (
        <p>Set a coordinator by name for each selected service first.</p>
      )}
      {!count && (
        <p>
          No duties selected. Use Add a preparation duty for a different
          assignment.
        </p>
      )}
      {chosen.length > 100 && <p>Choose up to 100 duties at a time.</p>}
      {error && <p role="alert">{error}</p>}
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={button}
          disabled={missingCoordinator || !count || chosen.length > 100}
          onClick={apply}
          data-h-step="Check the coordinators, workers and times. Saving adds the selected duties to each listed service."
        >
          Assign {count} {count === 1 ? "duty" : "duties"}
        </button>
        <PulseHint label="Repeat duties">
          Saving adds the assignments shown above. Workers see them in My next
          action. Existing duties stay unchanged.
        </PulseHint>
      </div>
    </div>
  );
}
