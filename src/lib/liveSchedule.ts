export type PublicMeeting = { title: string; status: "active" | "upcoming" | "inactive"; starts_at: string | null; opens_at: string | null };
const iso = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
export function publicMeeting(value: unknown): PublicMeeting {
  const row = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return {
    title: typeof row.title === "string" && row.title.trim() ? row.title.slice(0,120) : "Sunday service",
    status: row.status === "active" || row.status === "upcoming" ? row.status : "inactive",
    starts_at: iso(row.starts_at), opens_at: iso(row.opens_at),
  };
}
/** datetime-local fields always use WAT, which has no daylight-saving transitions. */
export function watInput(value: string | null | undefined): string {
  const valid = iso(value); return valid ? new Date(Date.parse(valid)+3600000).toISOString().slice(0,16) : "";
}
export function watInstant(value: string): string | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error("Enter a valid date and time (Lagos time).");
  const date = new Date(value+":00+01:00");
  if (!Number.isFinite(date.getTime()) || watInput(date.toISOString()) !== value) throw new Error("Enter a valid date and time (Lagos time).");
  return date.toISOString();
}
export function scheduleLabel(value: string): string {
  return new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Lagos",weekday:"long",day:"numeric",month:"long",year:"numeric",hour:"numeric",minute:"2-digit",hour12:true}).format(new Date(value))+" WAT";
}
