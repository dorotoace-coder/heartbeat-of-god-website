"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import PulseHint from "./PulseHint";

const topics = {
  guest: "Welcome messages on the day you visit and 2 and 7 days later",
  duty: "Updates about your assigned duties",
};
type Topic = keyof typeof topics;
type Preference = { purpose: Topic; revision: number; active: boolean };
type Account = { id: string; phone?: string; phone_confirmed_at?: string };

export default function WhatsAppPreferences({ account }: { account: Account }) {
  const [rows, setRows] = useState<Preference[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Checking your choices…");
  const verified = account.phone_confirmed_at && /^\+?[1-9]\d{7,14}$/.test(account.phone ?? "");

  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const { data, error } = await supabase.rpc("wa_preferences");
        if (error || !Array.isArray(data)) throw Error();
        if (live) {
          setRows(data);
          setMessage("");
        }
      } catch {
        if (live) setMessage("We couldn’t load your choices. Refresh to try again.");
      }
    }
    void load();
    return () => { live = false; };
  }, []);

  async function change(purpose: Topic, current?: Preference) {
    if (!rows || busy || (!current?.active && !verified)) return;
    setBusy(true);
    setMessage("Saving…");
    const active = !current?.active;
    try {
      const { data, error } = await supabase.rpc("wa_preference", {
        p_purpose: purpose, p_grant: active, p_revision: current?.revision ?? 0,
        p_actor: account.id, p_verified_at: account.phone_confirmed_at ?? null,
      });
      if (error || !Number.isSafeInteger(data) || data <= 0) throw Error();
      setRows([...rows.filter(r => r.purpose !== purpose), { purpose, revision: data, active }]);
      setMessage("Choice saved.");
    } catch {
      setRows(null);
      setMessage("We couldn’t confirm your choice. Refresh to check before trying again.");
    } finally {
      setBusy(false);
    }
  }

  return <section aria-labelledby="wa-title" className="rounded-3xl bg-white p-6 text-sm leading-6">
    <div className="flex items-center gap-2">
      <h2 id="wa-title" className="text-lg font-semibold">WhatsApp messages</h2>
      <PulseHint label="WhatsApp messages">Each choice saves immediately. You can turn either topic off here at any time.</PulseHint>
    </div>
    <p>{verified ? "Use your verified number ending in " + account.phone?.slice(-4) + "."
      : "You need a verified account phone to turn messages on. Editing your profile phone does not verify it."}</p>
    <p className="mb-3 text-slate-600">Optional. Each choice saves separately. No messages will be sent during setup.</p>
    {rows && (Object.keys(topics) as Topic[]).map(topic => {
      const row = rows.find(r => r.purpose === topic);
      const action = row?.active ? "Turn off" : "Turn on";
      return <div key={topic} className="flex flex-wrap items-center justify-between gap-3 border-t border-pulse-100 py-3">
        <p className="min-w-32 flex-1">{topics[topic]} · <strong>{row?.active ? "On" : "Off"}</strong></p>
        <button type="button" disabled={busy || (!verified && !row?.active)}
          data-h-task="whatsapp" data-h-step="Choose whether to receive this topic. Your choice saves immediately."
          aria-label={action + " " + topics[topic]} onClick={() => change(topic, row)}
          className="min-h-12 rounded-xl bg-pulse-950 px-4 font-semibold text-white disabled:opacity-60">{action}</button>
      </div>;
    })}
    <p role="status">{message}</p>
  </section>;
}
