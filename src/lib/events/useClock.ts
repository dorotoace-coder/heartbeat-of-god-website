"use client";
import { useEffect, useState } from "react";
/** Recheck date-driven UI on open pages, including after a sleeping tab resumes. */
export function useClock() {
  const [now, setNow] = useState<number | undefined>();
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const initial = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 30000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearTimeout(initial); clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, []);
  return now;
}
