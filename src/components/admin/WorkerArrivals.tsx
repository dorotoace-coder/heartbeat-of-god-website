"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import PulseHint from "./PulseHint";

type Arrival = {
  worker: string;
  mine: boolean;
  name: string | null;
  service: string;
  title: string;
  date: string;
  due: string;
  arrival: string | null;
  today: boolean;
  eta: string | null;
  decision: "emergency" | "excuse" | "count" | null;
  recent: boolean;
  late: boolean;
  total: number;
  review: "conversation" | "plan" | "resolved" | null;
};
type Snapshot = { lesson: boolean; pastor: boolean; rows: Arrival[] };
const button =
  "min-h-11 rounded-xl border border-pulse-200 bg-white px-3 py-2 font-semibold text-pulse-900 disabled:opacity-50";
const counted = (r: Arrival) =>
  r.recent && r.late && (!r.decision || r.decision === "count");

function guidance(rows: Arrival[]) {
  const first = rows[0],
    latest = rows.find(counted);
  if (rows.some((r) => r.decision === "emergency"))
    return first.mine
      ? "Your exception is awaiting review."
      : "Review an exception request.";
  if (first.mine) {
    const recent = rows.find((r) => r.arrival);
    if (recent && !recent.late && latest)
      return "Thank you for getting back on time.";
    if (recent?.decision === "excuse") return "Exception approved.";
    if (latest)
      return "Please plan to arrive by your duty time. Let your leader know if you need help.";
    return recent
      ? "Thank you for arriving on time."
      : "Check your expected arrival time.";
  }
  if (rows.some((r) => r.review === "plan"))
    return "Follow up on the agreed plan.";
  if (!latest) return "Check arrival updates.";
  if (latest.review === "resolved") return "Review complete.";
  if (latest.review === "plan") return "Follow up on the agreed plan.";
  if (first.total >= 4)
    return "Arrange a pastoral review and agree on support.";
  if (latest.review === "conversation") return "Conversation recorded.";
  return first.total >= 3
    ? "Arrange a private conversation."
    : "Check whether the worker needs support.";
}

export default function WorkerArrivals({
  overview = false,
}: {
  overview?: boolean;
}) {
  const [data, setData] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    async function load() {
      const { data, error } = await supabase.rpc("worker_punctuality");
      if (!active) return;
      if (error)
        setMessage("Arrival updates are unavailable. Refresh to try again.");
      else if (Array.isArray(data?.rows)) setData(data);
    }
    void load();
    return () => {
      active = false;
    };
  }, []);
  const groups = new Map<string, Arrival[]>();
  for (const row of data?.rows ?? []) {
    if (overview && row.mine) continue;
    const group = groups.get(row.worker) ?? [];
    group.push(row);
    groups.set(row.worker, group);
  }
  if (!groups.size && !message && (overview || !data?.lesson)) return null;
  async function save(r: Arrival, action: string, eta?: string) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    const { data, error } = await supabase.rpc("worker_punctuality", {
      p_action: action,
      p_worker: r.worker,
      p_service: r.service,
      p_eta: eta ?? null,
    });
    setBusy(false);
    if (error || !Array.isArray(data?.rows)) {
      setData(null);
      setMessage(
        "Save unconfirmed. Refresh and check your arrival details before trying again.",
      );
      return;
    }
    setData(data);
    setMessage(
      action === "eta"
        ? "Arrival estimate saved. This does not check you in."
        : "Arrival review updated.",
    );
  }
  function control(r: Arrival, action: string, label: string, help: string) {
    return (
      <div className="flex items-center">
        <button
          type="button"
          className={button}
          disabled={busy}
          data-h-step={help}
          onClick={() => {
            if (window.confirm(help)) void save(r, action);
          }}
        >
          {label}
        </button>
        <PulseHint label={label}>{help}</PulseHint>
      </div>
    );
  }
  return (
    <section className="mt-4 min-w-0 rounded-2xl border border-pulse-100 bg-white p-4 text-sm text-slate-900 print:hidden">
      <div className="flex items-center">
        <h3 className="text-lg font-semibold">Arrivals</h3>
        <PulseHint label="Arrivals">
          Each service counts once against the earliest accepted duty time.
          Missing check-ins do not count. Refresh for updates.
        </PulseHint>
      </div>
      {!overview && data?.lesson && <PunctualityLesson />}
      <p role="status">{message}</p>
      {[...groups].map(([id, rows]) => {
        const first = rows[0],
          latest = rows.find(counted);
        return (
          <details className="border-t py-2" key={id}>
            <summary
              className="min-h-11 cursor-pointer py-2"
              data-h-task={
                first.mine && rows.some((r) => r.today) ? "arrival" : undefined
              }
              data-h-step="Open the arrival details for this service."
            >
              <strong>
                {first.mine ? "You" : first.name || "Assigned worker"}
              </strong>{" "}
              · {first.total} late in 30 days
              <span className="block mt-1">{guidance(rows)}</span>
              {rows
                .filter((r) => r.today)
                .map((r) => (
                  <span className="block font-semibold" key={r.service}>
                    {r.title} · Due {r.due} WAT{" "}
                    {r.eta
                      ? " · Expected " + r.eta
                      : first.mine
                        ? " · I’m running late"
                        : ""}
                  </span>
                ))}
            </summary>
            {rows.map((r) => (
              <div
                key={r.service}
                className="mt-2 space-y-2 rounded-xl bg-pulse-50 p-3"
              >
                <p>
                  {r.date} · {r.title} · Due {r.due} WAT
                </p>
                <p>
                  {r.arrival
                    ? "Checked in " + r.arrival + " WAT"
                    : "No confirmed check-in"}
                  {r.decision === "emergency"
                    ? " · Exception pending"
                    : r.decision === "excuse"
                      ? " · Excused"
                      : r.late
                        ? " · Late"
                        : ""}
                </p>
                {r.mine && r.today && (
                  <form
                    className="flex flex-wrap items-end gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const eta = String(
                        new FormData(e.currentTarget).get("eta"),
                      );
                      const now = new Intl.DateTimeFormat("en-GB", {
                        timeZone: "Africa/Lagos",
                        hour: "2-digit",
                        minute: "2-digit",
                        hourCycle: "h23",
                      }).format(new Date());
                      if (eta <= now || eta <= r.due) {
                        setMessage(
                          "Choose a future time after your duty time today in WAT.",
                        );
                        return;
                      }
                      void save(r, "eta", eta);
                    }}
                  >
                    <label>
                      I’m running late · Expected arrival (WAT)
                      <input
                        type="time"
                        className="mt-1 block min-h-11 rounded-xl border p-2"
                        required
                        name="eta"
                        defaultValue={r.eta ?? ""}
                        data-h-step="Enter when you expect to arrive today in Lagos time."
                      />
                    </label>
                    <button
                      className={button}
                      disabled={busy}
                      data-h-step="Share the estimate with your assigned leader and Lead Pastor."
                    >
                      Share estimate
                    </button>
                    <PulseHint label="Share estimate">
                      Your assigned leader and Lead Pastor can see this estimate
                      in Pulse. You still need a check-in.
                    </PulseHint>
                  </form>
                )}
                {r.mine &&
                  (r.today || r.late) &&
                  !r.decision &&
                  control(
                    r,
                    "emergency",
                    "Request an exception",
                    "Ask for a private review of an emergency. This pauses counting until a decision.",
                  )}
                {!r.mine && (
                  <>
                    {(r.late || r.decision === "emergency") &&
                      r.decision !== "excuse" &&
                      control(
                        r,
                        "excuse",
                        "Excuse arrival",
                        "Exclude this service from lateness counts. The recorded time stays unchanged.",
                      )}
                    {(r.decision === "emergency" || r.decision === "excuse") &&
                      control(
                        r,
                        "count",
                        "Use recorded time",
                        "End the exception and count only a confirmed late check-in.",
                      )}
                    {r === latest &&
                      r.total >= 3 &&
                      !r.review &&
                      control(
                        r,
                        "conversation",
                        "Record conversation",
                        "Confirm that you spoke privately with the worker.",
                      )}
                    {r === latest &&
                      data?.pastor &&
                      r.total >= 4 &&
                      (!r.review || r.review === "conversation") &&
                      control(
                        r,
                        "plan",
                        "Record agreed plan",
                        "Confirm that you and the worker agreed on an improvement plan. No restrictions are imposed.",
                      )}
                    {r.review === "plan" &&
                      data?.pastor &&
                      control(
                        r,
                        "resolved",
                        "Complete review",
                        "Confirm you have followed up on this plan. Arrival records stay unchanged.",
                      )}
                  </>
                )}
              </div>
            ))}
          </details>
        );
      })}
    </section>
  );
}

export function PunctualityLesson({ preview = false }: { preview?: boolean }) {
  const [feedback, answer] = useState("");
  const [pending, setPending] = useState(false);
  async function complete() {
    setPending(true);
    const { error } = await supabase.rpc("worker_punctuality", {
      p_action: "check_in_on_arrival",
    });
    setPending(false);
    answer(
      error
        ? "Unable to record completion. Try again."
        : "Correct. Orientation completed.",
    );
  }
  return (
    <details className="rounded-2xl border bg-white p-4">
      <summary
        className="min-h-11 cursor-pointer py-2 font-semibold"
        data-h-step="Open the worker orientation on punctuality."
      >
        Worker orientation · Punctuality, preparation and faithfulness
      </summary>
      <p>
        Faithfulness starts with small commitments (Luke 16:10). Check your
        duties the day before. Prepare what you need and allow time for travel
        (Proverbs 22:29).
      </p>
      <p className="my-3">
        Serve diligently (Romans 12:11) and in good order (1 Corinthians 14:40).
        Your arrival time may be earlier than the service. If delayed, open My
        next action → Arrivals and share a realistic estimate. If you cannot
        attend, use I can’t make it.
      </p>
      <p>Does sharing an estimate count as attendance?</p>
      {preview ? (
        <p>No. Check in when you arrive.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={button}
              disabled={pending}
              data-h-step="Choose the answer that explains how attendance is recorded."
              onClick={() =>
                answer("An estimate is only a heads-up. Please try again.")
              }
            >
              Yes
            </button>
            <button
              type="button"
              disabled={pending}
              className={button}
              onClick={() => void complete()}
              data-h-step="Choose this answer to record completion."
            >
              No, I still need to check in
            </button>
            <PulseHint label="Orientation check">
              A correct response records your orientation completion. It never
              checks you in.
            </PulseHint>
          </div>
          <p role="status">{feedback}</p>
        </>
      )}
    </details>
  );
}
