import type { Duty } from "../preparation/model";

// Offline planning only. The caller supplies current, verified contact records.
type Purpose = "guest" | "duty";
type Consent = {
  person: string;
  phone: string;
  purpose: Purpose;
  verifiedAt: number;
  grantedAt: number;
  revokedAt: number | null;
};

function eligible(c: Consent, purpose: Purpose, now: number) {
  return c.purpose === purpose && c.revokedAt === null && !!c.person.trim()
    && /^\+[1-9]\d{7,14}$/.test(c.phone) && c.verifiedAt > 0
    && c.verifiedAt <= c.grantedAt && c.grantedAt <= now && Number.isFinite(now);
}

export function guestDraft(c: Consent, visit: number, now: number, prior: Set<string>) {
  if (!eligible(c, "guest", now) || !(visit > 0 && visit <= now)) return null;
  const day = Math.floor((now - visit) / 86400000);
  if (![0, 2, 7].includes(day)) return null;
  const key = JSON.stringify(["guest", c.person, visit, day]);
  if (prior.has(key)) return null;
  return { key, day, template: day === 0 ? "hbg_pulse_welcome" : null, state: "draft" } as const;
}

export function prayerIntake(text: unknown, permission: unknown) {
  if (permission !== true || typeof text !== "string" || !text.trim() || text.length > 2000) return null;
  return { text: text.trim(), visibility: "private", state: "review" } as const;
}

// Project a minimal assignment upstream. Never forward a Duty or its funding data.
type Assignment = Pick<Duty, "id" | "service_id" | "version" | "owner_id" |
  "cancelled" | "status" | "response"> & { serviceActive: boolean; scope: "service" | "treasury" };

export function dutyDraft(c: Consent, task: Assignment, now: number) {
  if (!eligible(c, "duty", now) || c.person !== task.owner_id || task.scope !== "service"
    || task.serviceActive !== true || task.cancelled !== false || task.status === "done"
    || task.response !== "pending") return null;
  const key = JSON.stringify(["duty", task.service_id, task.id, task.version, c.person]);
  return { key, template: "hbg_duty_assignment", state: "awaiting_template" } as const;
}

// Recheck the original assignment against a fresh snapshot. No RPC or send.
export function replyPreview(c: Consent, task: Assignment, now: number, key: string, action: unknown) {
  const draft = dutyDraft(c, task, now);
  if (!draft || draft.key !== key || (action !== "confirm" && action !== "need_cover")) return null;
  return { p_action: "respond", p_service: task.service_id, p_target: task.id,
    p_version: task.version, p_body: { response: action === "confirm" ? "accepted" : "declined" } };
}

export function dailyCounts(events: readonly ("guest" | "prayer" | "duty" | "cover")[]) {
  const counts = { guest: 0, prayer: 0, duty: 0, cover: 0 };
  for (const event of events) if (Object.hasOwn(counts, event)) counts[event]++;
  return counts;
}
