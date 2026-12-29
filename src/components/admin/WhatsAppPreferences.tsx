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
type Account = { id: string };
type PilotStatus = { sms_ready: boolean; challenge_last_four: string | null };
type VerifiedPhone = { last_four: string; verified_at: string };

const internationalNumber = /^\+[1-9]\d{7,14}$/;
const fieldClass = "mt-1 min-h-12 w-full rounded-xl border border-pulse-200 p-3";
const actionClass = "min-h-12 rounded-xl bg-pulse-950 px-4 font-semibold text-white disabled:opacity-60";

function normalisePhone(raw: string) {
  return raw.trim().replace(/[ ()-]/g, "");
}

export default function WhatsAppPreferences({ account, productionPilot = false }:
  { account: Account; productionPilot?: boolean }) {
  const [pilot, setPilot] = useState<PilotStatus | null>(null);
  const [verified, setVerified] = useState<VerifiedPhone | null>(null);
  const [revision, refresh] = useState(0);
  const [challengePhone, setChallengePhone] = useState("");
  const [verificationMessage, setVerificationMessage] = useState("");
  const authInFlight = useRef(false);
  const [checkingPhone, setCheckingPhone] = useState(false);
  const [rows, setRows] = useState<Preference[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Checking your choices…");

  const challengeSuffix = productionPilot ? pilot?.challenge_last_four : challengePhone.slice(-4);
  const canRequestCode = !productionPilot || pilot?.sms_ready === true;

  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const [choices, phone, pilotStatus] = await Promise.all([
          supabase.rpc("wa_preferences"),
          supabase.rpc("wa_verified_phone").maybeSingle<VerifiedPhone>(),
          productionPilot
            ? supabase.rpc("wa_production_pilot").maybeSingle<PilotStatus>()
            : Promise.resolve({ data: null, error: null }),
        ]);
        if (choices.error || !Array.isArray(choices.data) || phone.error || pilotStatus.error) throw Error();
        if (live && productionPilot && !pilotStatus.data) {
          setPilot(null);
          setRows(null);
          return;
        }
        if (live) {
          setPilot(pilotStatus.data);
          setRows(choices.data);
          setVerified(phone.data);
          setMessage("");
        }
      } catch {
        if (live) setMessage("We couldn’t load your choices. Refresh to try again.");
      }
    }
    void load();
    return () => { live = false; };
  }, [account.id, productionPilot, revision]);

  async function verifyPhone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (authInFlight.current || busy || !rows || verified || (!challengeSuffix && !canRequestCode)) return;
    const form = new FormData(event.currentTarget);
    const phone = normalisePhone(String(form.get("phone") ?? ""));
    const token = String(form.get("code") ?? "").trim();
    if (!challengeSuffix && !internationalNumber.test(phone)) {
      setVerificationMessage("Enter your mobile number with + and its country code.");
      return;
    }
    if (challengeSuffix && !/^\d{6}$/.test(token)) {
      setVerificationMessage("Enter the six digits from your text message.");
      return;
    }

    authInFlight.current = true;
    setCheckingPhone(true);
    setVerificationMessage(challengeSuffix ? "Checking your code…" : "Requesting a text message…");
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error || !data.session || data.session.user.id !== account.id) {
        setVerificationMessage("Your sign-in changed. Reopen your profile to continue.");
        return;
      }
      const result = await fetch("/api/pulse/phone-verification", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + data.session.access_token,
        },
        body: JSON.stringify(challengeSuffix ? { action: "check", code: token } : { action: "start", phone }),
      });
      if (!result.ok) throw Error();
      if (!challengeSuffix) {
        if (productionPilot) refresh(previous => previous + 1);
        else setChallengePhone(phone);
        setVerificationMessage("Check your texts for a six-digit code.");
        return;
      }
      setRows(null);
      refresh(previous => previous + 1);
      setChallengePhone("");
      setVerificationMessage("Number verified. Choose which WhatsApp messages you want.");
    } catch {
      if (productionPilot) refresh(previous => previous + 1);
      setVerificationMessage(challengeSuffix
        ? "We couldn’t confirm the code. Check the digits and try again."
        : productionPilot
          ? "We couldn’t confirm that a text was sent. A second text requires approval."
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
        p_actor: account.id, p_verified_at: verified?.verified_at ?? null,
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

  if (productionPilot && !pilot) return null;

  return <section aria-labelledby="wa-title" className="rounded-3xl bg-white p-6 text-sm leading-6">
    <div className="flex items-center gap-2">
      <h2 id="wa-title" className="text-lg font-semibold">WhatsApp messages</h2>
      <PulseHint label="WhatsApp messages">Each choice saves immediately. You can turn either topic off here at any time.</PulseHint>
    </div>
    <p>{verified ? "Use your verified number ending in " + verified.last_four + "."
      : "Verify a mobile number to turn messages on."}</p>
    {rows && !verified && !challengeSuffix && !canRequestCode &&
      <p className="my-3">Waiting for approval to send one verification text.</p>}
    {rows && !verified && (challengeSuffix || canRequestCode) && <form onSubmit={verifyPhone} className="my-4 space-y-3">
      <div className="flex items-center gap-2">
        <h3 className="font-semibold">Verify your mobile number</h3>
        <PulseHint label="Verify your mobile number">Use a number you can receive texts on. Verifying it keeps your messaging choices off until you turn them on.</PulseHint>
      </div>
      {challengeSuffix ? <label key="code" className="block">
        Code for the number ending in {challengeSuffix}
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
          data-h-step={challengeSuffix ? "Check your code." : "Ask for a verification text."}>
          {challengeSuffix ? "Verify code" : "Text me a code"}
        </button>
        {challengeSuffix && !productionPilot && <button type="button" disabled={checkingPhone} className="min-h-12 px-3 underline"
          onClick={() => { setChallengePhone(""); setVerificationMessage(""); }}>Start again</button>}
      </div>
    </form>}
    <p role="status">{verificationMessage}</p>
    <p className="mb-3 text-slate-600">Optional. Each choice saves separately. WhatsApp delivery is off.</p>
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
