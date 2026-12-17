"use client";
import { useState, useRef } from "react";
import { supabase } from "@/lib/supabase";
import type { PreparationState } from "@/lib/preparation/model";
import { PersonName, departmentName, type StaffPerson } from "./PersonPicker";
import PulseHint from "./PulseHint";
import { button, field } from "./preparationShared";

function offset(day: string, days: number) {
  const d = new Date(day);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function month(day: string, n: number) {
  const d = new Date(day);
  const original = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + n, 1);
  const last = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
  ).getUTCDate();
  d.setUTCDate(Math.min(last, original));
  return d.toISOString().slice(0, 10);
}
function caption(day: string) {
  return new Date(day).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
type Props = {
  state: PreparationState;
  people: StaffPerson[] | null;
  lock: (busy: boolean) => void;
  saved: (day: string, time: string, count: number) => Promise<void>;
};
export default function ServiceSeries({ state, people, lock, saved }: Props) {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
  }).format(new Date());
  const last = offset(today, 180);
  const sunday = offset(today, 7 - new Date(today).getUTCDay());
  const [title, setTitle] = useState("Sunday Celebration Service"),
    [time, setTime] = useState("09:00"),
    [first, setFirst] = useState(sunday),
    [end, setEnd] = useState(offset(month(today, 2), -1)),
    [frequency, setFrequency] = useState("weekly");
  const [pool, setPool] = useState<string[]>([]),
    [picks, setPicks] = useState<Record<string, string>>({}),
    [error, setError] = useState(""),
    [query, setQuery] = useState("");
  const busy = useRef(false);
  const byId = new Map(people?.map((p) => [p.user_id, p]));
  const matches = people?.filter((p) =>
    [p.full_name, departmentName(p.department), p.designation]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const days: string[] = [];
  if (first >= today && first <= end && end <= last && time && title.trim()) {
    for (let n = 0; n < 26; n++) {
      const day =
        frequency === "monthly"
          ? month(first, n)
          : offset(first, n * (frequency === "weekly" ? 7 : 14));
      if (day > end) break;
      days.push(day);
    }
  }
  const rows = days.map((day) => {
    const slot = state.services.find(
      (s) => s.service_date === day && s.service_time.slice(0, 5) === time,
    );
    const skip =
      slot &&
      (slot.version > 0 ||
        slot.cancelled ||
        slot.title.trim().toLowerCase() !== title.trim().toLowerCase());
    return { day, slot, skip, person: picks[day] || "" };
  });
  const active = rows.filter((r) => !r.skip);
  const ready = active.length > 0 && active.every((r) => byId.has(r.person));
  function reset() {
    setError("");
    setPicks({});
  }
  async function save() {
    if (!ready || busy.current) return;
    busy.current = true;
    lock(true);
    setError("");
    try {
      const { data, error } = await supabase
        .rpc("schedule_service_series", {
          p_title: title.trim(),
          p_time: time,
          p_dates: active.map((r) => ({
            day: r.day,
            person: r.person,
            existing: r.slot?.id ?? null,
          })),
        })
        .abortSignal(AbortSignal.timeout(20000));
      if (error || data !== active.length) {
        setError(
          error?.code === "40001"
            ? "The calendar changed. Refresh and review your dates."
            : error?.code === "22023"
              ? error.message
              : error?.code === "42501"
                ? "Lead Pastor calendar access is required."
                : "Save could not be confirmed. Refresh the calendar before retrying.",
        );
        return;
      }
      await saved(active[0].day, time, data);
    } catch {
      setError(
        "Save could not be confirmed. Refresh the calendar before retrying.",
      );
    } finally {
      busy.current = false;
      lock(false);
    }
  }
  return (
    <details className="min-w-0 rounded-2xl border border-pulse-200 bg-white p-4">
      <summary
        className="min-h-11 cursor-pointer font-semibold"
        data-h-task="series"
        data-h-step="Plan a series, review each date and save once."
      >
        Plan multiple services
      </summary>
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          Start with the next two months of Sundays.
          <PulseHint label="Plan multiple services">
            The first date sets the weekday. Monthly dates use the same day or
            the last day of a shorter month. Changing the schedule clears date
            assignments.
          </PulseHint>
        </div>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2" onChange={reset}>
          <label>
            Service name
            <input
              className={field}
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            Repeat
            <select
              className={field}
              value={frequency}
              onChange={(e) => setFrequency(e.target.value)}
            >
              <option value="weekly">Weekly</option>
              <option value="fortnightly">Every two weeks</option>
              <option value="monthly">Monthly</option>
            </select>
          </label>
          <label>
            First service
            <input
              className={field}
              type="date"
              min={today}
              max={last}
              value={first}
              onChange={(e) => setFirst(e.target.value)}
            />
          </label>
          <label>
            Through
            <input
              className={field}
              type="date"
              min={first || today}
              max={last}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
          <label>
            Start time (WAT)
            <input
              className={field}
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </label>
        </div>
        {!days.length ? (
          <p role="status">
            Enter a name, time and dates in order within the next 180 days.
          </p>
        ) : (
          <>
            <p>
              Choose coordinators by name. Rotate them in selection order or
              pick one per date.
            </p>
            <label className="block">
              Find coordinators
              <input
                className={field}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <div className="max-h-56 overflow-y-auto">
              {people === null
                ? "Loading people…"
                : !people.length
                  ? "No verified people available. Refresh to try again."
                  : !matches?.length
                    ? "No matching names. Try a shorter name."
                    : matches.map((p) => (
                        <label
                          key={p.user_id}
                          className="flex min-h-11 items-center gap-3 py-2"
                        >
                          <input
                            type="checkbox"
                            checked={pool.includes(p.user_id)}
                            onChange={(e) => {
                              setPool(
                                e.target.checked
                                  ? [...pool, p.user_id]
                                  : pool.filter((i) => i !== p.user_id),
                              );
                              reset();
                            }}
                          />
                          <PersonName
                            name={p.full_name}
                            designation={p.designation}
                            email={p.email}
                          />
                        </label>
                      ))}
            </div>
            <button
              type="button"
              className={button}
              disabled={!pool.length || !active.length}
              onClick={() => {
                setPicks(
                  Object.fromEntries(
                    active.map((r, i) => [r.day, pool[i % pool.length]]),
                  ),
                );
                setError("");
              }}
            >
              Rotate selected coordinators ({pool.length})
            </button>
            <p className="text-sm">
              {pool.length > 0 && (
                <span className="block break-words">
                  Order ·{" "}
                  {pool.map((id) => byId.get(id)?.full_name).join(" → ")}
                </span>
              )}
              Changing the list clears assignments. Rotation replaces your
              choices below.
            </p>
            <h3 className="font-semibold">
              Review dates · {active.length} to save
            </h3>
            {rows.map((r) => (
              <div key={r.day} className="border-t py-2">
                {r.skip ? (
                  <p>
                    {caption(r.day)} · Skipped · {r.slot?.title} already
                    scheduled
                  </p>
                ) : (
                  <label className="block">
                    {caption(r.day)} ·{" "}
                    {r.slot ? "Existing service" : "New service"}
                    <select
                      className={field}
                      value={r.person}
                      onChange={(e) => {
                        setPicks({ ...picks, [r.day]: e.target.value });
                        setError("");
                      }}
                    >
                      <option value="">Choose coordinator</option>
                      {pool.map((id) => {
                        const p = byId.get(id);
                        return (
                          p && (
                            <option key={id} value={id}>
                              {[
                                p.full_name,
                                p.designation,
                                departmentName(p.department),
                                p.email,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </option>
                          )
                        );
                      })}
                    </select>
                  </label>
                )}
              </div>
            ))}
            <p>
              Each coordinator gets a duty in My next action to confirm. Pulse
              checks reported absences when you save. Preparation is due one day
              before the service, or immediately for a service less than a day
              away.
            </p>
            {error && <p role="alert">{error}</p>}
            {!ready && (
              <p role="status">
                {active.length
                  ? "Select people above and assign every available date."
                  : "All dates already have plans or another service."}
              </p>
            )}
            <button
              type="button"
              className={button}
              disabled={!ready}
              onClick={save}
              data-h-step="Review names and skipped dates before saving all services."
            >
              Save all services
            </button>
          </>
        )}
      </div>
    </details>
  );
}
