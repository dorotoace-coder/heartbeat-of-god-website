export type ServicePlan = {
  id: string;
  title: string;
  service_date: string;
  service_time: string;
  coordinator: string | null;
  version: number;
  cancelled: boolean;
  needs_review: boolean;
  can_manage: boolean;
};
export type Funding = {
  amount: number;
  currency: "NGN" | "CAD";
  expense_id: string | null;
  expense_status: string | null;
  released: boolean;
  receipt_submitted: boolean;
  actual_amount: number | null;
  receipt_ref: string | null;
  balance_recorded: boolean;
  settled: boolean;
};
export type Duty = {
  id: string;
  service_id: string;
  title: string;
  category: string;
  owner_id: string;
  owner: string | null;
  backup_id: string | null;
  backup: string | null;
  due_at: string;
  arrival_at: string | null;
  response: "pending" | "accepted" | "declined";
  backup_response: "pending" | "accepted" | "declined";
  status: "todo" | "in_progress" | "blocked" | "done";
  note: string;
  cancelled: boolean;
  version: number;
  funding: Funding | null;
};
export type PreparationState = {
  actor: string;
  lead: boolean;
  finance: boolean;
  churches: string[];
  expense_options: {
    id: string;
    label: string;
    amount: number;
    currency: string;
    status: string;
  }[];
  services: ServicePlan[];
  tasks: Duty[];
};
export function watInput(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()))
    throw Error("Enter a valid Lagos date and time.");
  return new Date(date.getTime() + 3600000).toISOString().slice(0, 16);
}
export function watInstant(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))
    throw Error("Enter a Lagos date and time.");
  const instant = new Date(value + ":00+01:00").toISOString();
  if (watInput(instant) !== value)
    throw Error("Enter a valid Lagos date and time.");
  return instant;
}
export function fundingClosed(f: Funding, cancelled = false) {
  return (
    !f.released &&
    (["rejected", "voided"].includes(f.expense_status ?? "") ||
      (cancelled && !f.expense_id))
  );
}
export function fundingLabel(f: Funding | null, cancelled = false) {
  if (!f) return "No funding requested";
  if (f.settled) return "Expense settled";
  if (fundingClosed(f, cancelled)) return "Funding request closed";
  if (f.receipt_submitted) return "Receipt submitted · Treasury review needed";
  if (f.released) return "Advance released · receipt needed";
  return f.expense_status === "approved"
    ? "Approved · release pending"
    : f.expense_status === "rejected"
      ? "Expense rejected"
      : f.expense_status === "voided"
        ? "Expense voided · Treasury review needed"
        : "Funding requested";
}
export function counts(tasks: Duty[], cancelled = false) {
  const active = tasks.filter((t) => !t.cancelled);
  return {
    total: active.length,
    done: active.filter((t) => t.status === "done").length,
    waiting: active.filter((t) => t.response !== "accepted").length,
    blocked: active.filter((t) => t.status === "blocked").length,
    unsettled: tasks.filter(
      (t) =>
        t.funding &&
        !t.funding.settled &&
        !fundingClosed(t.funding, cancelled || t.cancelled),
    ).length,
  };
}


export function dutyLink(service: string, duty?: string) {
  return `/admin?view=preparation&service=${encodeURIComponent(service)}${duty ? `#duty-${encodeURIComponent(duty)}` : ''}`;
}
export function serviceStart(plan: ServicePlan) {
  return Date.parse(`${plan.service_date}T${plan.service_time}+01:00`);
}
export type NextAction = { task: Duty; plan: ServicePlan; kind: 'reply' | 'receipt' | 'review' | 'cover' | 'backup' | 'prepare'; text: string; priority: number };
export function workerActions(state: PreparationState): NextAction[] {
  return state.tasks.flatMap((task): NextAction[] => {
    const plan = state.services.find(s => s.id === task.service_id);
    if (!plan) return [];
    const owner = task.owner_id === state.actor;
    const backup = task.backup_id === state.actor;
    if (!owner && !backup) return [];
    const item = (kind: NextAction['kind'], text: string, priority: number): NextAction[] => [{ task, plan, kind, text, priority }];
    // Advances survive cancellation; the recipient still needs to provide evidence.
    if (owner && task.funding?.released && !task.funding.receipt_submitted && !task.funding.settled)
      return item('receipt', 'Submit your purchase receipt', 0);
    if (plan.cancelled || task.cancelled || task.status === 'done') return [];
    if (plan.needs_review) return item('review', 'The service time changed. Wait for your coordinator to confirm it.', 1);
    const response = owner ? task.response : task.backup_response;
    if (response === 'pending') return item('reply', backup ? 'Can you be available as backup?' : 'Can you help with this duty?', 2);
    if (response === 'declined') return item('cover', 'You asked for cover. Your coordinator can arrange it.', 5);
    if (backup) return item('backup', 'You are available as backup. Wait for your coordinator to assign you.', 5);
    if (task.status === 'blocked') return item('prepare', 'Tell your coordinator what help you need.', 1);
    return item('prepare', task.status === 'in_progress' ? 'Continue your preparation' : 'Prepare for your duty', 3);
  }).sort((a, b) => a.priority - b.priority || Date.parse(a.task.due_at) - Date.parse(b.task.due_at) || a.task.id.localeCompare(b.task.id));
}
export type ServiceAttention = { plan: ServicePlan; cover: Duty[]; overdue: Duty[]; blocked: Duty[]; waiting: Duty[]; funding: Duty[]; status: 'Needs cover' | 'Needs attention' | 'Ready' | 'Not started'; };
export function pastorAttention(state: PreparationState, now: number): ServiceAttention[] {
  if (!state.lead) return [];
  return state.services.flatMap((plan): ServiceAttention[] => {
    const tasks = state.tasks.filter(t => t.service_id === plan.id);
    const active = tasks.filter(t => !t.cancelled && !plan.cancelled);
    const funding = tasks.filter(t => t.funding && !t.funding.settled && !fundingClosed(t.funding, plan.cancelled || t.cancelled));
    // Past/cancelled services remain only when financial follow-through is outstanding.
    if ((plan.cancelled || serviceStart(plan) < now) && !funding.length) return [];
    const cover = active.filter(t => t.status !== 'done' && t.response === 'declined');
    const overdue = active.filter(t => t.status !== 'done' && Date.parse(t.due_at) < now);
    const blocked = active.filter(t => t.status === 'blocked');
    const waiting = active.filter(t => t.status !== 'done' && t.response === 'pending');
    const attention = plan.needs_review || !plan.coordinator || overdue.length || blocked.length || waiting.length || funding.length;
    return [{plan,cover,overdue,blocked,waiting,funding,status:cover.length ? 'Needs cover' : attention ? 'Needs attention' : !active.length ? 'Not started' : active.every(t => t.status === 'done') ? 'Ready' : 'Needs attention'}];
  }).sort((a,b) => {
    const rank = {'Needs cover':0,'Needs attention':1,'Not started':2,'Ready':3};
    return rank[a.status] - rank[b.status] || serviceStart(a.plan) - serviceStart(b.plan);
  });
}
