/**
 * Display helpers for showing one service or event moment in other places.
 * Lagos time stays the primary time everywhere; these only add a small secondary line.
 * Nothing here changes how times are stored or scheduled. No imports, so node tests can load it.
 */
const MINISTRY_ZONE = "Africa/Lagos";

/** The places shown on the secondary line, in order. Intl handles daylight saving for each. */
export const OTHER_PLACES = [
  { label: "Germany", zone: "Europe/Berlin" },
  { label: "Winnipeg", zone: "America/Winnipeg" },
] as const;

type Clock = "12h" | "24h";

function timeIn(zone: string, instant: Date, clock: Clock) {
  return new Intl.DateTimeFormat(clock === "12h" ? "en-US" : "en-GB", {
    hour: clock === "12h" ? "numeric" : "2-digit", minute: "2-digit", hour12: clock === "12h", timeZone: zone,
  }).format(instant);
}

function dayIn(zone: string, instant: Date) {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: zone }).format(instant);
}

function weekdayIn(zone: string, instant: Date) {
  return new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: zone }).format(instant);
}

/**
 * The instant for a Lagos calendar date and wall-clock time, as stored on services
 * ("2026-12-13", "16:00" or "16:00:00"). Lagos keeps UTC+1 all year.
 */
export function lagosInstant(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}/.test(time)) return null;
  const instant = new Date(`${date}T${time.slice(0, 5)}:00+01:00`);
  return Number.isFinite(instant.getTime()) ? instant : null;
}

/** "4:00 PM" (12h) or "16:00" (24h) in Lagos. Add TIME_LABEL from labels.ts after it. */
export function lagosTime(instant: Date, clock: Clock = "12h") {
  return timeIn(MINISTRY_ZONE, instant, clock);
}

/**
 * "4:00 PM Germany · 10:00 AM Winnipeg". When the day differs from the Lagos day,
 * the weekday is added, for example "6:00 PM Sat Winnipeg".
 */
export function otherPlacesLine(instant: Date | null, clock: Clock = "12h") {
  if (!instant || !Number.isFinite(instant.getTime())) return "";
  const lagosDay = dayIn(MINISTRY_ZONE, instant);
  return OTHER_PLACES.map(({ label, zone }) => {
    const day = dayIn(zone, instant) === lagosDay ? "" : ` ${weekdayIn(zone, instant)}`;
    return `${timeIn(zone, instant, clock)}${day} ${label}`;
  }).join(" · ");
}

/** Secondary line for a stored service date and Lagos time. Empty when the values cannot be read. */
export function serviceOtherPlaces(date: string, time: string, clock: Clock = "24h") {
  return otherPlacesLine(lagosInstant(date, time), clock);
}
