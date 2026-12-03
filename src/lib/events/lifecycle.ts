export type TimedEvent = {
  event_date: string;
  event_ends_at?: string | null;
  registration_closes_at?: string | null;
};

/** Stored instants must carry their timezone. Legacy venue-local times are WAT. */
export function venueInstant(value: string): number {
  return Date.parse(/(?:Z|[+-]\d\d:\d\d)$/i.test(value) ? value : `${value}+01:00`);
}
export function eventPhase(event: TimedEvent, now = Date.now()): "upcoming" | "live" | "past" | "unknown" {
  const start = venueInstant(event.event_date);
  const end = event.event_ends_at ? venueInstant(event.event_ends_at) : start;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return "unknown";
  if (now >= end) return "past";
  return now < start ? "upcoming" : "live";
}
export function registrationOpen(event: TimedEvent, now = Date.now()): boolean {
  const phase = eventPhase(event, now);
  const close = venueInstant(event.registration_closes_at || event.event_date);
  return (phase === "upcoming" || phase === "live") && Number.isFinite(close) && now < close;
}
export function safeEventLink(value?: string | null): string | null {
  if (!value) return null;
  if (/^\/(?!\/)/.test(value) && !/[\\\r\n]/.test(value)) return value;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password ? url.href : null; } catch { return null; }
}
