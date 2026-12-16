"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import PulseHint from "./PulseHint";

type Route = { id: string; route: "independent" | "pastoral"; label: string };
type Item = {
  id: string;
  mine: boolean;
  route: Route["route"];
  created: string;
  contact: string | null;
  status: string;
};
type Inbox = { routes: Route[]; items: Item[]; contact: string };
const next: Record<string, [string, string, string]> = {
  Received: [
    "acknowledge",
    "Acknowledge",
    "Confirm you have seen the request. The sender can see its status.",
  ],
  Acknowledged: [
    "follow",
    "Record follow-up",
    "Confirm you have followed up privately. No message will be sent.",
  ],
  "Follow-up": [
    "close",
    "Close request",
    "Close only after follow-up is complete. This removes it from your queue and shows Closed to the sender.",
  ],
};
const button =
  "min-h-11 rounded-xl border border-pulse-200 px-4 py-2 text-pulse-950 disabled:opacity-50";
export default function ConductRequests() {
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [selected, select] = useState("");
  const [safe, confirmSafe] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Checking availability…");
  useEffect(() => {
    let live = true;
    async function load() {
      const { data, error } = await supabase.rpc("conduct_requests");
      if (!live) return;
      setMessage(
        error
          ? "Unable to load requests. Check your connection and refresh."
          : "",
      );
      if (!error) setInbox(data);
    }
    void load();
    const clear = () => {
      setMessage("Refresh to reopen private requests.");
      setInbox(null);
      select("");
      confirmSafe(false);
    };
    window.addEventListener("pagehide", clear);
    return () => {
      live = false;
      window.removeEventListener("pagehide", clear);
    };
  }, []);
  const choice = inbox?.routes.find((r) => r.id === selected);
  async function act(action: string, target: string) {
    if (busy) return;
    setBusy(true);
    const sending = action === "send";
    const { data, error } = await supabase.rpc("conduct_requests", {
      p_action: action,
      p_target: target,
      ...(sending ? { p_route: choice?.route, p_contact: inbox?.contact } : {}),
    });
    setBusy(false);
    select("");
    confirmSafe(false);
    if (error) {
      setInbox(null);
      setMessage(
        "Save unconfirmed. Refresh and check the status before trying again.",
      );
      return;
    }
    setInbox(data);
    setMessage(
      sending
        ? "Request received. Return here to check for acknowledgment."
        : "Status updated.",
    );
  }
  return (
    <main
      id="main-content"
      className="mx-auto max-w-2xl space-y-5 p-5 pb-32 text-slate-900 print:hidden"
    >
      <div className="flex items-center gap-2">
        <h1 className="text-2xl font-semibold">Raise a concern</h1>
        <PulseHint label="Raise a concern">
          Request a private conversation. Only the selected reviewer can see
          your request in Pulse, along with you.
        </PulseHint>
      </div>
      <p>
        This inbox is not monitored for emergencies. For immediate danger,
        contact local emergency services.
      </p>
      <p role="status">{message}</p>
      {!inbox && message !== "Checking availability…" && (
        <button className={button} onClick={() => location.reload()}>
          Refresh
        </button>
      )}
      {inbox && (
        <>
          {inbox.routes.length ? (
            <form
              className="space-y-4 rounded-2xl border border-pulse-100 bg-white p-5"
              onSubmit={(e) => {
                e.preventDefault();
                if (choice && safe) void act("send", choice.id);
              }}
            >
              <fieldset disabled={busy} className="space-y-2">
                <legend className="font-semibold">
                  Who should contact you?
                </legend>
                <p>
                  If this involves the Senior Pastor, choose Independent. If you
                  cannot choose an impartial reviewer or use your email safely,
                  seek help outside Pulse.
                </p>
                {inbox.routes.map((r) => (
                  <label
                    key={r.id}
                    className="flex min-h-11 items-center gap-3"
                  >
                    <input
                      type="radio"
                      name="recipient"
                      required
                      checked={selected === r.id}
                      onChange={() => {
                        select(r.id);
                        confirmSafe(false);
                      }}
                      data-h-task="concern"
                      data-h-step="Choose one reviewer without a conflict."
                    />
                    <span>
                      {r.route === "independent" ? "Independent" : "Pastoral"} ·{" "}
                      {r.label}
                    </span>
                  </label>
                ))}
              </fieldset>
              {choice && (
                <>
                  <p className="break-words">
                    This shares your login email ({inbox.contact}) with{" "}
                    {choice.label}. Discuss the details privately. No automatic
                    email is sent.
                  </p>
                  <label className="flex min-h-11 items-center gap-3">
                    <input
                      type="checkbox"
                      required
                      checked={safe}
                      disabled={busy}
                      onChange={(e) => confirmSafe(e.target.checked)}
                      data-h-step="Confirm that the reviewer can safely use your email."
                    />
                    It is safe to contact me at this address.
                  </label>
                  <div className="flex items-center">
                    <button
                      type="submit"
                      disabled={!safe || busy}
                      className={button}
                      data-h-step="Send your request when ready."
                    >
                      Request a conversation
                    </button>
                    <PulseHint label="Request a conversation">
                      The reviewer sees your email in Pulse. Sending again keeps
                      one open request with this reviewer.
                    </PulseHint>
                  </div>
                </>
              )}
            </form>
          ) : (
            <p>
              Online requests are unavailable. Please speak directly with an
              independent person you trust.
            </p>
          )}
          {inbox.items.map((item) => {
            const step = !item.mine && next[item.status];
            return (
              <article
                key={item.id}
                className="rounded-xl border bg-white p-4 space-y-2"
              >
                <div className="flex items-center">
                  <h2 className="font-semibold">
                    {item.mine ? "Your request" : "For your review"} ·{" "}
                    {item.route}
                  </h2>
                  <PulseHint label="Request status">
                    Received means saved. Acknowledged means the reviewer has
                    seen it. Closure records the end of follow-up.
                  </PulseHint>
                </div>
                <p>
                  {new Date(item.created).toLocaleDateString()} · {item.status}
                </p>
                {item.status === "Reviewer unavailable" && (
                  <p>
                    Please choose another reviewer or seek help outside Pulse.
                  </p>
                )}
                {step && (
                  <>
                    <p className="break-words">{item.contact}</p>
                    <div className="flex items-center">
                      <button
                        className={button}
                        disabled={busy}
                        onClick={() => {
                          if (
                            step[0] === "acknowledge" ||
                            window.confirm(step[2])
                          )
                            void act(step[0], item.id);
                        }}
                        data-h-step={step[2]}
                      >
                        {step[1]}
                      </button>
                      <PulseHint label={step[1]}>{step[2]}</PulseHint>
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </>
      )}
    </main>
  );
}
