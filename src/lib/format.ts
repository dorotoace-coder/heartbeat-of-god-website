/** Event timestamps represent instants. Display venue time in Nigeria (WAT). */
export function formatEventDate(iso: string) {
  const d = new Date(iso);
  return {
    full: d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "Africa/Lagos" }),
    short: d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "Africa/Lagos" }).toUpperCase(),
    time: `${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" })} WAT`,
  };
}

/** True once the given calendar day (YYYY-MM-DD) has fully ended in Nigeria (WAT, UTC+1). */
export function isPastDay(day: string, now: number = Date.now()): boolean {
  return now > new Date(`${day}T23:59:59+01:00`).getTime();
}

/** Convert an instant to the datetime-local field used by the WAT event editor. */
export function eventInputValue(iso: string): string {
  return new Date(new Date(iso).getTime() + 60 * 60 * 1000).toISOString().slice(0, 16);
}

/** Nigeria has no daylight saving changes. Interpret the editor value as WAT. */
export function eventInputToIso(value: string): string {
  return new Date(`${value}+01:00`).toISOString();
}
