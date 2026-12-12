"use client";
import { useRef, type FormEvent } from "react";
import { watInput, watInstant, type Duty } from "@/lib/preparation/model";
import { field, button, type Run } from "./preparationShared";
import { TIME_LABEL } from "@/lib/pulse/labels";
export default function TaskForm({
  task,
  run,
  busy,
  feedback,
}: {
  task?: Duty;
  run: Run;
  busy: boolean;
  feedback?: string;
}) {
  const draft = useRef<string | null>(null);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      values = new FormData(form);
    draft.current ??= crypto.randomUUID();
    try {
      const ok = await run(
        "save_task",
        task?.id ?? draft.current,
        task?.version ?? 0,
        {
          title: values.get("title"),
          category: values.get("category"),
          owner_email: values.get("owner"),
          backup_email: values.get("backup"),
          remove_backup: values.get("remove_backup") === "on",
          due_at: watInstant(String(values.get("due"))),
          arrival_at: values.get("arrival")
            ? watInstant(String(values.get("arrival")))
            : null,
        },
      );
      if (ok) {
        draft.current = null;
        if (!task) form.reset();
      }
    } catch (error) {
      form.querySelector<HTMLElement>("[role=status]")!.textContent =
        error instanceof Error ? error.message : "Check the dates.";
    }
  }
  return (
    <form onSubmit={submit} className="mt-4 grid gap-4 sm:grid-cols-2">
      <label className="sm:col-span-2">
        Duty
        <input
          name="title"
          required
          minLength={3}
          maxLength={160}
          defaultValue={task?.title}
          placeholder="For example, prepare the generator"
          className={field}
        />
      </label>
      <label>
        Area
        <select
          name="category"
          defaultValue={task?.category ?? "facilities"}
          className={field}
        >
          <option value="facilities">Facilities</option>
          <option value="people">People</option>
          <option value="programme">Service program</option>
        </select>
      </label>
      <label>
        Responsible worker’s login email
        <input
          name="owner"
          type="email"
          required={!task}
          placeholder={
            task ? "Leave blank to keep the worker" : "Existing verified login"
          }
          className={field}
        />
      </label>
      <label>
        Backup worker’s login email
        <input
          name="backup"
          type="email"
          placeholder={task ? "Leave blank to keep the backup" : "Optional"}
          className={field}
        />
      </label>
      {task && (
        <label className="flex items-center gap-2">
          <input type="checkbox" name="remove_backup" />
          Remove backup
        </label>
      )}
      <label>
        Due by ({TIME_LABEL})
        <input
          name="due"
          type="datetime-local"
          required
          defaultValue={task ? watInput(task.due_at) : undefined}
          className={field}
        />
      </label>
      <label>
        Arrival time ({TIME_LABEL}, optional)
        <input
          name="arrival"
          type="datetime-local"
          defaultValue={
            task?.arrival_at ? watInput(task.arrival_at) : undefined
          }
          className={field}
        />
      </label>
      <p className="text-sm text-slate-600 sm:col-span-2">
        Use operational details only. Editing a duty asks its workers to confirm
        again.
      </p>
      <button disabled={busy} className={button}>
        {task ? "Save duty changes" : "Add duty"}
      </button>
      <p role="status" className="text-sm">{feedback}</p>
    </form>
  );
}
