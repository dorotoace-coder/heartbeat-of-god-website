"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import PulseHint from "./PulseHint";

const topics = {
  guest: "Welcome messages on the day you visit and 2 and 7 days later",
  duty: "Updates about your assigned duties",
};
type Topic = keyof typeof topics;
type Preference = { purpose: Topic; revision: number; active: boolean };
type Account = { id: string; phone?: string; phone_confirmed_at?: string };

const internationalNumber = /^\+[1-9]\d{7,14}$/;
const fieldClass = "mt-1 min-h-12 w-full rounded-xl border border-pulse-200 p-3";
const actionClass = "min-h-12 rounded-xl bg-pulse-950 px-4 font-semibold text-white disabled:opacity-60";

function normalisePhone(raw: string) {
  return raw.trim().replace(/[ ()-]/g, "");
}

export default function WhatsAppPreferences({ account: initialAccount }: { account: Account }) {
  const [account, setAccount] = useState(initialAccount);
  const [challengePhone, setChallengePhone] = useState("");
  const [verificationMessage, setVerificationMessage] = useState("");
  const authInFlight = useRef(false);
  const [checkingPhone, setCheckingPhone] = useState(false);
  const [rows, setRows] = useState<Preference[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Checking your choices…");
  const verified = Boolean(account.phone_confirmed_at && account.phone &&
    internationalNumber.test("+" + account.phone.replace(/^\+/, "")));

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
  }, [account]);

  async function verifyPhone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (authInFlight.current || busy || !rows || verified) return;
    const form = new FormData(event.currentTarget);
    const phone = challengePhone || normalisePhone(String(form.get("phone") ?? ""));
    const token = String(form.get("code") ?? "").trim();
    if (!internationalNumber.test(phone)) {
      setVerificationMessage("Enter your mobile number with + and its country code.");
      return;
    }
    if (challengePhone && !/^\d{6}$/.test(token)) {
      setVerificationMessage("Enter the six digits from your text message.");
      return;
    }

    authInFlight.current = true;
    setCheckingPhone(true);
    setVerificationMessage(challengePhone ? "Checking your code…" : "Requesting a text message…");
    try {
      const current = await supabase.auth.getUser();
      if (current.error || current.data.user?.id !== account.id) {
        setVerificationMessage("Your sign-in changed. Reopen your profile to continue.");
        return;
      }
      if (!challengePhone && current.data.user.phone_confirmed_at) {
        setRows(null);
        setAccount(current.data.user);
        setChallengePhone("");
        setVerificationMessage("Your account number is already verified.");
        return;
      }
      if (!challengePhone) {
        const result = await supabase.auth.updateUser({ phone });
        if (result.error || result.data.user?.id !== account.id || result.data.user.phone_confirmed_at) throw Error();
        setChallengePhone(phone);
        setVerificationMessage("Check your texts for a six-digit code.");
        return;
      }
      const result = await supabase.auth.verifyOtp({ phone, token, type: "phone_change" });
      if (result.error || result.data.user?.id !== account.id) throw Error();
      const confirmed = await supabase.auth.getUser();
      const user = confirmed.data.user;
      if (confirmed.error || user?.id !== account.id || !user.phone_confirmed_at ||
          "+" + user.phone?.replace(/^\+/, "") !== phone) throw Error();
      setRows(null);
      setAccount(user);
      setChallengePhone("");
      setVerificationMessage("Number verified. Choose which WhatsApp messages you want.");
    } catch {
      setVerificationMessage(challengePhone
        ? "We couldn’t confirm the code. Check it or start again for a new text."
        : "We couldn’t request a code. Check the number and try again in a moment.");
    } finally {
      authInFlight.current = false;
      setCheckingPhone(false);
    }
  }

  async function change(purpose: Topic, current?: Preference) {
    if (!rows || busy || checkingPhone || (!current?.active && !verified)) return;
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
      : "Verify a mobile number to turn messages on."}</p>
    {rows && !verified && <form onSubmit={verifyPhone} className="my-4 space-y-3">
      <div className="flex items-center gap-2">
        <h3 className="font-semibold">Verify your mobile number</h3>
        <PulseHint label="Verify your mobile number">Use a number you can receive texts on. Verifying it keeps your messaging choices off until you turn them on.</PulseHint>
      </div>
      {challengePhone ? <label key="code" className="block">
        Code for the number ending in {challengePhone.slice(-4)}
        <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
          required disabled={checkingPhone} className={fieldClass}
          data-h-step="Enter the six digits from your text message." />
      </label> : <label key="phone" className="block">
        Mobile number with country code
        <input name="phone" type="tel" autoComplete="tel" maxLength={32}
          required disabled={checkingPhone} className={fieldClass}
          data-h-step="Enter your number starting with + and your country code." />
      </label>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={checkingPhone || busy} className={actionClass}
          data-h-step={challengePhone ? "Check your code." : "Ask for a verification text."}>
          {challengePhone ? "Verify code" : "Text me a code"}
        </button>
        {challengePhone && <button type="button" disabled={checkingPhone} className="min-h-12 px-3 underline"
          onClick={() => { setChallengePhone(""); setVerificationMessage(""); }}>Start again</button>}
      </div>
    </form>}
    <p role="status">{verificationMessage}</p>
    <p className="mb-3 text-slate-600">Optional. Each choice saves separately. WhatsApp delivery is off during setup.</p>
    {rows && (Object.keys(topics) as Topic[]).map(topic => {
      const row = rows.find(r => r.purpose === topic);
      const action = row?.active ? "Turn off" : "Turn on";
      return <div key={topic} className="flex flex-wrap items-center justify-between gap-3 border-t border-pulse-100 py-3">
        <p className="min-w-32 flex-1">{topics[topic]} · <strong>{row?.active ? "On" : "Off"}</strong></p>
        <button type="button" disabled={busy || checkingPhone || (!verified && !row?.active)}
          data-h-task="whatsapp" data-h-step="Choose whether to receive this topic. Your choice saves immediately."
          aria-label={action + " " + topics[topic]} onClick={() => change(topic, row)}
          className={actionClass}>{action}</button>
      </div>;
    })}
    <p role="status">{message}</p>
  </section>;
}
