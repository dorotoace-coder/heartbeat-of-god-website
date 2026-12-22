import { MINISTRY_EMAIL, SERVICE_TIMES, SITE_NAME, SITE_URL } from "../site";

const serviceTimeZones = [
  { label: "Lagos", timeZone: "Africa/Lagos" },
  { label: "Winnipeg", timeZone: "America/Winnipeg" },
] as const;

export const frontDeskMenu = {
  name: SITE_NAME,
  email: MINISTRY_EMAIL,
  services: SERVICE_TIMES,
  timeZone: serviceTimeZones[0].timeZone,
  serviceTimeZones,
  live: SITE_URL + "/live",
  dailyWord: SITE_URL + "/daily-word",
  welcome: SITE_URL + "/connect",
  prayer: SITE_URL + "/prayer-wall",
} as const;

// Use a dated service instant so Winnipeg's local day and daylight saving time are correct.
export function formatMenuServiceTime(instant: Date) {
  return serviceTimeZones.map(({ label, timeZone }) => {
    const time = new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      hour: "numeric",
      minute: "2-digit",
    }).format(instant);
    return `${time} ${label}`;
  }).join(" · ");
}
