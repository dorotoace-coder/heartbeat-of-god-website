/**
 * Newcomer follow-up rules, as pure functions. The database enforces the same rules
 * (supabase/migrations/20261211134700_newcomer_followup.sql); these decide what to show.
 * Ministry time is Africa/Lagos (WAT).
 */
export const MINISTRY_TIME_ZONE = "Africa/Lagos";
export type Step = "welcome" | "call" | "visit";
export type AttemptOutcome = "no_answer" | "message_sent" | "left_voicemail";
export type ContactOutcome = "call_answered" | "reply_received" | "visit_made" | "video_call";
export type Outcome = AttemptOutcome | ContactOutcome;
export type NewcomerStatus = "no_permission" | "open" | "completed" | "no_response";

export type Checkpoint = { step: Step; due_at: string; completed_at: string | null; attempts: number };
export type NewcomerPlan = {
  id: string; full_name: string; phone: string | null; kind: "first_timer" | "new_convert";
  status: NewcomerStatus; review_state: "awaiting" | "kept_closed" | null; owner_id: string | null;
  registered_at: string; closed_at: string | null; version: number; checkpoints: Checkpoint[];
  call_attempts: number; first_call_attempt: string | null; linked_registrations: number;
};

export const steps: Step[] = ["welcome", "call", "visit"];
export const stepLabels: Record<Step, string> = {
  welcome: "Welcome message", call: "Phone call", visit: "Visit or video call",
};
export const stepWindows: Record<Step, string> = {
  welcome: "within 24 hours", call: "within 36 hours", visit: "within 7 days",
};
export const kindLabels = { first_timer: "First-time visitor", new_convert: "New convert" } as const;
export const attemptLabels: Record<AttemptOutcome, string> = {
  no_answer: "No answer", message_sent: "Message sent", left_voicemail: "Left voicemail",
};
export const contactLabels: Record<ContactOutcome, string> = {
  call_answered: "Call answered", reply_received: "Reply received", visit_made: "Visit made", video_call: "Video call held",
};
export const outcomeLabels: Record<Outcome, string> = { ...attemptLabels, ...contactLabels };

export const NO_RESPONSE_ATTEMPTS = 3;
export const NO_RESPONSE_HOURS = 72;
const HOUR = 3_600_000;

/** A one-way try (attempt) or a two-way conversation (contact). Only a contact completes a checkpoint. */
export function entryKind(outcome: Outcome): "attempt" | "contact" {
  return outcome in attemptLabels ? "attempt" : "contact";
}
/** Contacts that count for each checkpoint. A message reply is not a phone call. */
export function contactsFor(step: Step): ContactOutcome[] {
  if (step === "welcome") return ["reply_received", "call_answered", "visit_made", "video_call"];
  if (step === "call") return ["call_answered", "video_call", "visit_made"];
  return ["visit_made", "video_call"];
}
export function completesCheckpoint(step: Step, outcome: Outcome) {
  return entryKind(outcome) === "contact" && contactsFor(step).includes(outcome as ContactOutcome);
}

/** Calendar date and offset (minutes east of UTC) in the ministry time zone. */
function zoned(instant: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: MINISTRY_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(instant);
  const part = (name: string) => Number(parts.find(value => value.type === name)!.value);
  const asUtc = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second"));
  return { year: part("year"), month: part("month"), day: part("day"), offset: Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60_000) };
}
export function ministryDate(instant: Date) {
  const { year, month, day } = zoned(instant);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
/** Due times from registration: welcome +24h, call +36h, visit by 23:59 WAT seven ministry days later. */
export function checkpointDueDates(registeredAt: Date): Record<Step, Date> {
  const { year, month, day } = zoned(registeredAt);
  const visitWall = Date.UTC(year, month - 1, day + 7, 23, 59);
  const offset = zoned(new Date(visitWall)).offset;
  return {
    welcome: new Date(registeredAt.getTime() + 24 * HOUR),
    call: new Date(registeredAt.getTime() + 36 * HOUR),
    visit: new Date(visitWall - offset * 60_000),
  };
}

export type CheckpointState = "done" | "overdue" | "today" | "upcoming";
export function checkpointState(checkpoint: Pick<Checkpoint, "due_at" | "completed_at">, now: Date): CheckpointState {
  if (checkpoint.completed_at) return "done";
  const due = new Date(checkpoint.due_at);
  if (due.getTime() < now.getTime()) return "overdue";
  return ministryDate(due) === ministryDate(now) ? "today" : "upcoming";
}
export function nextCheckpoint(plan: Pick<NewcomerPlan, "status" | "checkpoints">): Checkpoint | null {
  if (plan.status !== "open") return null;
  return [...plan.checkpoints].filter(item => !item.completed_at)
    .sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at))[0] ?? null;
}

/** The owner may close as No response after three call attempts spanning about 72 hours, with no call contact. */
export function noResponseReady(plan: Pick<NewcomerPlan, "status" | "checkpoints" | "call_attempts" | "first_call_attempt">, now: Date) {
  if (plan.status !== "open") return { ready: false, reason: "This follow-up is closed." };
  if (plan.checkpoints.find(item => item.step === "call")?.completed_at) return { ready: false, reason: "The phone call has already been answered." };
  if (plan.call_attempts < NO_RESPONSE_ATTEMPTS)
    return { ready: false, reason: `${plan.call_attempts} of ${NO_RESPONSE_ATTEMPTS} call attempts recorded.` };
  const waited = plan.first_call_attempt ? now.getTime() - Date.parse(plan.first_call_attempt) : 0;
  if (waited < NO_RESPONSE_HOURS * HOUR) {
    const left = Math.ceil((NO_RESPONSE_HOURS * HOUR - waited) / HOUR);
    return { ready: false, reason: `Keep trying. No response can be recorded in about ${left} ${left === 1 ? "hour" : "hours"}.` };
  }
  return { ready: true, reason: "" };
}

/** Phone matching key: the last ten digits, or nothing for numbers shorter than seven digits. */
export function phoneKey(phone: string | null | undefined) {
  const digits = (phone ?? "").replace(/[^0-9]/g, "");
  return digits.length >= 7 ? digits.slice(-10) : null;
}
export function nameKey(name: string | null | undefined) {
  return (name ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}
export type Registration = { id: string; name: string; phone: string | null; first_visit: string | null; registered_at?: string };
/** The earlier registration this person matches, by phone or by name and first visit date. */
export function findDuplicate<T extends Registration>(candidate: Omit<Registration, "id">, existing: T[]) {
  const phone = phoneKey(candidate.phone), name = nameKey(candidate.name);
  const matches = existing.filter(item => (phone !== null && phoneKey(item.phone) === phone) ||
    (!!candidate.first_visit && item.first_visit === candidate.first_visit && nameKey(item.name) === name));
  matches.sort((a, b) => (a.registered_at ?? "").localeCompare(b.registered_at ?? "") || a.id.localeCompare(b.id));
  const match = matches[0];
  if (!match) return null;
  return { match, reason: phone !== null && phoneKey(match.phone) === phone ? "same_phone" as const : "same_name_first_visit" as const };
}

/** One newcomer action per open plan the signed-in person owns, soonest first. */
export function myNewcomerActions(plans: NewcomerPlan[], userId: string | null, now: Date) {
  if (!userId) return [];
  return plans.filter(plan => plan.owner_id === userId).flatMap(plan => {
    const checkpoint = nextCheckpoint(plan);
    return checkpoint ? [{ plan, checkpoint, state: checkpointState(checkpoint, now) }] : [];
  }).sort((a, b) => Date.parse(a.checkpoint.due_at) - Date.parse(b.checkpoint.due_at) || a.plan.id.localeCompare(b.plan.id));
}

export function wat(instant: string | Date) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: MINISTRY_TIME_ZONE, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
    .format(new Date(instant)) + " WAT";
}

/** What the intake worker is told. Operational only: no owner names or notes. */
export function intakeMessage(result: { outcome: "created" | "no_permission" | "duplicate"; status?: string | null; registered_on?: string | null }) {
  if (result.outcome === "no_permission") return "Person recorded. No contact permission, so no follow-up tasks were created.";
  if (result.outcome === "duplicate") return `Person recorded. They were already registered${result.registered_on ? ` on ${result.registered_on}` : ""}, so they stay on that follow-up plan${result.status === "no_permission" ? " (no contact permission yet)" : ""}. No second plan was created.`;
  return "Person recorded. Newcomer follow-up started: welcome message within 24 hours.";
}

const rejections: Record<string, string> = {
  HB051: "Check the details and choose what happened.",
  HB052: "This follow-up changed. Refresh and try again.",
  HB053: "That checkpoint is already complete. Refresh to see it.",
  HB054: "This follow-up is closed. Refresh to see it.",
  HB055: "Choose a member of the follow-up team.",
  HB056: "No response can be recorded after three call attempts over about 72 hours.",
  "42501": "Your account cannot change this follow-up.",
};
export function newcomerRejection(code: string | null | undefined) {
  return (code && rejections[code]) || null;
}
