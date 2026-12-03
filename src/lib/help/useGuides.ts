"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { signInGuide, type PulseGuide } from "./self-service";

export function useGuides(enabled = true) {
  const [guides, setGuides] = useState<PulseGuide[]>([signInGuide]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    let version = 0;
    let lastUser: string | undefined;
    async function load(id?: string) {
      const request = ++version;
      setGuides([signInGuide]);
      if (!id) { setState("ready"); return; }
      setState("loading");
      try {
        const { data, error } = await supabase.from("pulse_help_guides").select("guide").order("id");
        if (!current || version !== request) return;
        if (error) throw error;
        setGuides([signInGuide,...(data ?? []).map(row => row.guide as PulseGuide)]);
        setState("ready");
      } catch { if (current && version === request) setState("error"); }
    }
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const id = session?.user.id;
      if (event !== "INITIAL_SESSION" && id === lastUser) return;
      lastUser = id;
      // Leave the auth callback before starting a database request.
      queueMicrotask(() => { if (current) void load(id); });
    });
    return () => { current = false; data.subscription.unsubscribe(); };
  }, [enabled, attempt]);
  return { guides, state, retry: () => setAttempt(n => n + 1) };
}
