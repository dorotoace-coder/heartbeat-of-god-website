"use client";

import { useState } from "react";
import Link from "next/link";
import { Spinner } from "@/components/ui/Button";
import { Check } from "lucide-react";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { MINISTRY_EMAIL } from "@/lib/site";

/** Stores a real sign-up in Supabase `inquiries`; falls back to email if that fails. */
export default function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("sending");
    if (!isSupabaseConfigured) {
      setState("error");
      return;
    }
    const { error } = await supabase.from("inquiries").insert([
      { full_name: "Newsletter subscriber", email, type: "Newsletter Signup", message: "Please add me to ministry updates." },
    ]);
    setState(error ? "error" : "done");
  };

  if (state === "done") {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-gold-soft">
        <Check size={16} className="shrink-0" aria-hidden />
        <span>You’re subscribed to ministry email updates. <Link href="/login" className="underline underline-offset-4">Sign in to Pulse OS</Link></span>
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <label htmlFor="newsletter-email" className="block text-sm font-semibold text-white">Get ministry email updates</label>
      <p id="newsletter-purpose" className="text-xs leading-5 text-white/75">Email updates only—this does not create a Pulse OS account.</p>
      <div className="flex flex-wrap gap-2">
        <input
          id="newsletter-email"
          required
          type="email"
          autoComplete="email"
          aria-describedby="newsletter-purpose"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email address"
          className="min-h-11 min-w-0 flex-[1_1_170px] rounded-full border border-white/25 bg-white/5 px-4 text-sm text-white placeholder:text-white/65 focus:outline-none focus:ring-2 focus:ring-gold/70"
        />
        <button
          type="submit"
          disabled={state === "sending"}
          aria-busy={state === "sending"}
          className="inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full bg-gold px-4 text-xs font-semibold text-ink transition hover:bg-gold-soft active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold disabled:cursor-wait disabled:opacity-70 motion-reduce:transform-none"
        >
          {state === "sending" && <Spinner className="h-3.5 w-3.5" />}
          {state === "sending" ? "Subscribing…" : "Subscribe to updates"}
        </button>
      </div>
      <p className="text-xs leading-5 text-white/75">Looking for your ministry workspace? <Link href="/login" className="font-semibold text-gold-soft underline underline-offset-4">Sign in to Pulse OS</Link></p>
      {state === "error" && (
        <p role="alert" className="text-xs text-white/70">
          We couldn’t save that just now.{" "}
          <a
            className="text-gold-soft underline underline-offset-2"
            href={`mailto:${MINISTRY_EMAIL}?subject=${encodeURIComponent("Please add me to HBG updates")}&body=${encodeURIComponent(`Please add ${email} to ministry updates.`)}`}
          >
            Email us to subscribe
          </a>
          .
        </p>
      )}
    </form>
  );
}
