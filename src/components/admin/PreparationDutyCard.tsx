"use client";
import type {
  Duty,
  PreparationState,
  ServicePlan,
} from "@/lib/preparation/model";
import PreparationFunding from "./PreparationFunding";
import TaskForm from "./PreparationTaskForm";
import { field, button, dateLabel, type Run } from "./preparationShared";
import { displayLabel, dutyStatusLabels, dutyResponseLabels } from "@/lib/pulse/labels";
export default function DutyCard({
  task: t,
  plan,
  state,
  run,
  busy,
  refresh,
  feedback,
}: {
  task: Duty;
  plan: ServicePlan;
  state: PreparationState;
  run: Run;
  busy: boolean;
  refresh: () => Promise<void>;
  feedback?: string;
}) {
  const owner = t.owner_id === state.actor,
    backup = t.backup_id === state.actor,
    available = !plan.cancelled && !plan.needs_review && !t.cancelled;
  return (
    <article tabIndex={-1} id={`duty-${t.id}`} className="min-w-0 rounded-3xl border border-pulse-100 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="break-words text-xl font-semibold text-pulse-950">
          {t.title}
        </h3>
        <span className="rounded-full bg-pulse-50 px-3 py-1 text-sm">
          {t.cancelled ? "Cancelled" : displayLabel(t.status, dutyStatusLabels)}
        </span>
      </div>
      <p className="mt-2 text-sm">
        Responsible: {t.owner ?? "Assigned worker"} · {displayLabel(t.response, dutyResponseLabels)}
      </p>
      <p className="mt-1 text-sm">Due {dateLabel(t.due_at)}</p>
      {t.arrival_at && (
        <p className="mt-1 text-sm">Arrive {dateLabel(t.arrival_at)}</p>
      )}
      {t.backup_id && (
        <p className="mt-1 text-sm text-slate-600">
          Backup: {t.backup ?? "Assigned worker"} · {displayLabel(t.backup_response, dutyResponseLabels)}
        </p>
      )}
      {t.note && (
        <p className="mt-3 break-words rounded-xl bg-amber-50 p-3 text-sm">
          {t.note}
        </p>
      )}
      {available && t.status !== "done" && (owner || backup) && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            disabled={busy}
            className={button}
            onClick={() =>
              void run("respond", t.id, t.version, { response: "accepted" })
            }
          >
            {backup ? "I can be the backup" : "I can serve"}
          </button>
          <button
            disabled={busy}
            className={button}
            onClick={() =>
              void run("respond", t.id, t.version, { response: "declined" })
            }
          >
            {backup ? "I can’t be the backup" : "I can’t serve"}
          </button>
        </div>
      )}
      {available && (owner || plan.can_manage) && t.response === "accepted" && (
        <details className="mt-4">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">
            Update progress
          </summary>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const v = new FormData(e.currentTarget);
              await run("status", t.id, t.version, {
                status: v.get("status"),
                note: v.get("note"),
              });
            }}
            className="grid gap-3"
          >
            <label>
              Progress
              <select name="status" defaultValue={t.status} className={field}>
                <option value="todo">Not started</option>
                <option value="in_progress">In progress</option>
                <option value="blocked">Stuck</option>
                <option value="done">Done</option>
              </select>
            </label>
            <label>
              Note
              <input
                name="note"
                maxLength={500}
                defaultValue={t.note}
                placeholder="What is stopping you? No private pastoral details"
                className={field}
              />
            </label>
            <button disabled={busy} className={button}>
              Save progress
            </button>
          </form>
        </details>
      )}
      {feedback && <p role="status" className="mt-3 rounded-xl bg-pulse-50 p-3 text-sm">{feedback}</p>}
      {!t.coordinator_duty && <PreparationFunding
        task={t}
        plan={plan}
        state={state}
        run={run}
        busy={busy}
        refresh={refresh}
      />}
      {available && !t.coordinator_duty && plan.can_manage && (
        <details className="mt-4">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">
            Manage this duty
          </summary>
          <TaskForm task={t} run={run} busy={busy} />
          {t.backup_id && (
            <button
              disabled={busy || t.backup_response !== "accepted"}
              className={`${button} mt-3`}
              onClick={() => void run("use_backup", t.id, t.version, {})}
            >
              Use confirmed backup
            </button>
          )}
          <button
            disabled={busy}
            className={`${button} ml-2 mt-3`}
            onClick={() => {
              if (
                window.confirm(
                  "Cancel this duty? Funding records will be retained.",
                )
              )
                void run("cancel_task", t.id, t.version, {});
            }}
          >
            Cancel duty
          </button>
        </details>
      )}
    </article>
  );
}
