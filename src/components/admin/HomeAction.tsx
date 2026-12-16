"use client";

import { dutyLink } from "@/lib/preparation/model";
import { dateLabel } from "./preparationShared";
import PulseHint from "./PulseHint";

const labels = {
  noticeReview: ["An absence notice still needs acknowledgment", "Check notice"],
  coverReview: ["Cover is still unconfirmed", "Check cover"],
  blocked: ["A worker needs help with a duty", "Review duty"],
  overdue: ["A duty is past its deadline", "Check progress"],
  prepare: ["Your duty needs attention", "Update progress"],
  reportReview: ["A department report is overdue", "Check report"],
  acknowledge: ["A worker has sent an absence notice", "Review notice"],
  invite: ["A duty needs cover", "Find cover"],
  confirm: ["A replacement has accepted", "Review cover"],
  reply: ["Can you serve?", "Review duty"],
  backup: ["Can you be the backup?", "Review backup duty"],
  report: ["Your department report is ready to fill in", "Open report"],
};

export type Suggestion = {
  kind: keyof typeof labels;
  service: string;
  target: string;
  date: string;
  time: string;
  due?: string | null;
  urgent?: boolean;
};

export default function HomeAction({ action, onSkip }: { action: Suggestion; onSkip: () => void }) {
  const { kind, service, target, date, time } = action;
  const [title, link] = labels[kind];
  const href = ["reply", "backup", "prepare", "blocked", "overdue"].includes(kind) ? dutyLink(service, target)
    : kind === "reportReview" ? "/admin?view=service-reports&service=" + encodeURIComponent(service) + "#report-" + encodeURIComponent(service + "-" + target)
    : kind === "report" ? "/admin?view=department-reports#report-" + encodeURIComponent(service + "-" + target)
    : "/admin?view=absences#notice-" + encodeURIComponent(target);
  return <section aria-label="Wordie’s next suggestion" className="mt-5 rounded-2xl border border-pulse-100 bg-pulse-50/60 p-4">
    <div className="flex items-center gap-2">
      <h2 className="font-semibold">{title}</h2>
      <PulseHint label="Wordie’s suggestion">Wordie checks for cover, duties and reports while Home is open. Opening a task saves nothing. Later hides this reminder for this visit.</PulseHint>
    </div>
    <p className="mb-3 text-sm">Service · {date} · {time} WAT</p>
    {action.due && ["prepare","blocked","overdue"].includes(kind) &&
      <p className="mb-3 text-sm">Duty due · {dateLabel(action.due)}</p>}
    {kind === "reportReview" && <p className="mb-3 text-sm">The reporter has had at least 24 hours to submit.</p>}
    <div className="flex flex-wrap gap-x-4">
      <a className="inline-flex min-h-11 items-center rounded-xl bg-pulse-950 px-4 font-semibold text-white" href={href}>{link}</a>
      <button type="button" className="min-h-11 underline" onClick={onSkip}>Later</button>
    </div>
  </section>;
}

// React mounts these cards only after their permission-filtered lists arrive.
export function focusHomeTarget(card: HTMLElement | null) {
  if (card && window.location.hash === "#" + card.id) {
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: "start", behavior: "instant" });
  }
}
