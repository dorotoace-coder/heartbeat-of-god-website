"use client";
import { useEffect, useState } from "react";
import type { EventRow } from "@/lib/data";
/** Refresh open pages without moving focus or replacing unsaved form state. */
export function usePublicEvents(initial: EventRow[]) {
  const [events, setEvents] = useState(initial);
  useEffect(() => {
    let current = true;
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch("/api/public-events", { signal: controller.signal });
        if (!response.ok) return;
        const data = await response.json();
        if (current && Array.isArray(data) && data.every(e => typeof e.id === "string" && typeof e.event_date === "string")) setEvents(data);
      } catch { /* Existing cards still expire locally when offline. */ }
    }
    const timer = window.setInterval(() => void refresh(), 60000);
    const visible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", visible);
    return () => { current = false; controller.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", visible); };
  }, []);
  return events;
}
