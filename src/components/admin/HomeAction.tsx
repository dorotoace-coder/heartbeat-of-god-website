"use client";

import { dutyLink } from "@/lib/preparation/model";
import PulseHint from "./PulseHint";

const labels = {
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
};

export default function HomeAction({ action, onSkip }: { action: Suggestion; onSkip: () => void }) {
  const { kind, service, target, date, time } = action;
  const [title, link] = labels[kind];
  const href = kind === "reply" || kind === "backup" ? dutyLink(service, target)
    : kind === "report" ? "/admin?view=department-reports#report-" + encodeURIComponent(service + "-" + target)
    : "/admin?view=absences#notice-" + encodeURIComponent(target);
  return <section aria-label="H’s next suggestion" className="mt-5 rounded-2xl border border-pulse-100 bg-pulse-50/60 p-4">
    <div className="flex items-center gap-2">
      <h2 className="font-semibold">{title}</h2>
      <PulseHint label="H’s suggestion">H checks for cover, duty replies and reports when you open Home. Opening a task saves nothing. Later hides it for this visit.</PulseHint>
    </div>
    <p className="mb-3 text-sm">Service · {date} · {time} WAT</p>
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
