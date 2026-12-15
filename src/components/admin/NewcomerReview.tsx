"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Match = {
  id: string; name: string; original: string; visit: string | null; original_visit: string | null;
  reason: "same_phone" | "same_name_first_visit"; permission: boolean;
};
type Referral = { id: string; name: string; destination: string; receiver: string | null };
const action = "min-h-11 rounded-xl border border-pulse-200 bg-white px-4 py-2 font-semibold text-pulse-950 disabled:opacity-50";

export default function NewcomerReview({ outgoing = false, refreshKey, onSaved }: {
  outgoing?: boolean; refreshKey: number; onSaved?: () => void;
}) {
  const [queue, setQueue] = useState<{ matches: Match[]; referrals: Referral[] }>({ matches: [], referrals: [] });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [receipts, matches] = await Promise.all([
          supabase.rpc("newcomer_referrals", { p_outgoing: outgoing }),
          outgoing ? supabase.rpc("newcomer_match_queue") : null,
        ]);
        if (!active) return;
        if (receipts.error || matches?.error) throw new Error();
        setQueue({ matches: matches?.data ?? [], referrals: receipts.data ?? [] });
        setProblem("");
      } catch {
        if (active) {
          setQueue({ matches: [], referrals: [] });
          setProblem("Could not load pending reviews. Refresh to check again.");
        }
      }
    }
    void load();
    return () => { active = false; };
  }, [outgoing, refreshKey, revision]);

  async function save(call: PromiseLike<{ error: unknown }>, done: string) {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      const result = await call;
      if (result.error) throw new Error();
      setMessage(done);
      setRevision(n => n + 1);
      onSaved?.();
    } catch {
      setProblem("Save unconfirmed. Refresh and check the list before retrying.");
    } finally { setBusy(false); }
  }

  const count = queue.matches.length + queue.referrals.length;
  if (!count && !message && !problem) return null;
  return <section className="my-3 space-y-3" aria-label="Newcomer reviews">
    {problem && <p role="alert">{problem} <button type="button" className={action} onClick={() => setRevision(n => n + 1)}>Refresh</button></p>}
    <p role="status">{message}</p>
    {count > 0 && <details className="rounded-2xl border border-pulse-200 bg-white p-4">
      <summary className="min-h-11 cursor-pointer py-2 font-semibold">{outgoing ? "Check matches and pending referrals" : "Referrals for you"} ({count})</summary>
      {queue.matches.map(m => <form key={m.id} className="space-y-2 border-t py-4" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const different = data.get("decision") === "different";
        void save(supabase.rpc("newcomer_resolve_match", { p_person: m.id, p_decision: data.get("decision"),
          p_identity_checked: data.has("confirmed") }), different
            ? "Kept the new registration separate with its own permission." : "Registration linked. The earlier permission is unchanged.");
      }}>
        <p className="font-semibold">{m.reason === "same_phone" ? "Similar phone number" : "Same name and visit date"}</p>
        <p>New registration · {m.name} · {m.visit ?? "Visit date unknown"}</p>
        <p>Earlier registration · {m.original} · {m.original_visit ?? "Visit date unknown"}</p>
        <p>New contact permission · {m.permission ? "Yes" : "No"}. Linking keeps the earlier permission unchanged.</p>
        <p>Check both identities independently. Leave this pending if unsure.</p>
        <label className="block">Decision<select name="decision" required className="block min-h-11 w-full rounded-lg border p-2">
          <option value="">Choose after checking</option><option value="different">Different people</option>
          <option value="same">Same person</option>
        </select></label>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="confirmed" required />I verified both identities.</label>
        <button className={action} disabled={busy}>Save decision</button>
      </form>)}
      {queue.referrals.map(r => <div key={r.id} className="space-y-2 border-t py-4">
        <p>{r.name} · {r.destination === "foundation_school" ? "Foundation School" : "Department"}</p>
        <p>{outgoing ? `Awaiting acceptance · ${r.receiver}` : "Accept responsibility for the next step. This does not enrol the person."}</p>
        <button type="button" className={action} disabled={busy} onClick={() => void save(supabase.rpc("newcomer_answer_referral",
          { p_request: r.id, p_action: outgoing ? "withdrawn" : "accepted" }),
          outgoing ? "Referral withdrawn. Follow-up is still open." : "Referral accepted. The sender can see the handoff.")}>
          {outgoing ? "Withdraw referral" : "Accept referral"}
        </button>
      </div>)}
    </details>}
  </section>;
}
