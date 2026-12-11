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

export function preparationError(action: string, error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("Use an existing verified login email"))
    return action === "plan"
      ? "Coordinator not saved: use an existing, confirmed Pulse OS login. A contact record alone is not a login. Use your own login email for the first test."
      : "Duty not saved: the worker and backup must use existing, confirmed Pulse OS logins. A contact record alone is not a login.";
  if (!message || /fetch|network|abort|timed out/i.test(message))
    return "Save could not be confirmed. Your entries are still here; check your connection and retry.";
  return message;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
const text = (v: unknown): v is string => typeof v === 'string';
const nullableText = (v: unknown) => v === null || text(v);
const positive = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const instant = (v: unknown) => text(v) && Number.isFinite(Date.parse(v));
function validService(value: unknown): value is ServicePlan {
  if (!record(value) || !text(value.service_date) || !text(value.service_time)) return false;
  const date = Date.parse(value.service_date + 'T00:00:00Z');
  return text(value.id) && !!value.id && text(value.title) && Number.isFinite(date)
    && new Date(date).toISOString().slice(0,10) === value.service_date
    && /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?$/.test(value.service_time)
    && Number.isInteger(value.version) && Number(value.version) >= 0
    && nullableText(value.coordinator)
    && ['cancelled','needs_review','can_manage'].every(k => typeof value[k] === 'boolean');
}
function validDuty(value: unknown): value is Duty {
  if (!record(value)) return false;
  const f = value.funding;
  return ['id','service_id','title','owner_id','category','note'].every(k => text(value[k]))
    && nullableText(value.owner) && nullableText(value.backup_id) && nullableText(value.backup)
    && instant(value.due_at) && (value.arrival_at === null || instant(value.arrival_at))
    && ['pending','accepted','declined'].includes(String(value.response))
    && ['pending','accepted','declined'].includes(String(value.backup_response))
    && ['todo','in_progress','blocked','done'].includes(String(value.status))
    && typeof value.cancelled === 'boolean' && Number.isInteger(value.version) && Number(value.version) > 0
    && (f === null || record(f) && positive(f.amount) && ['NGN','CAD'].includes(String(f.currency))
      && nullableText(f.expense_id) && nullableText(f.expense_status) && nullableText(f.receipt_ref)
      && (f.actual_amount === null || positive(f.actual_amount))
      && ['released','receipt_submitted','balance_recorded','settled'].every(k => typeof f[k] === 'boolean'));
}
export function validPreparationState(value: unknown): value is PreparationState {
  return record(value) && text(value.actor) && !!value.actor
    && typeof value.lead === 'boolean' && typeof value.finance === 'boolean'
    && Array.isArray(value.churches) && value.churches.every(text)
    && Array.isArray(value.services) && value.services.every(validService)
    && new Set(value.services.map(s => s.id)).size === value.services.length
    && Array.isArray(value.tasks) && value.tasks.every(validDuty)
    && new Set(value.tasks.map(t => t.id)).size === value.tasks.length
    && Array.isArray(value.expense_options) && value.expense_options.every(e => record(e)
      && text(e.id) && text(e.label) && positive(e.amount) && text(e.currency) && text(e.status));
}

export function nextServiceId(services: ServicePlan[], now: number) {
  const active = services.filter(s => !s.cancelled);
  const upcoming = active.filter(s => serviceStart(s) >= now).sort((a,b) => serviceStart(a)-serviceStart(b));
  const latest = [...(active.length ? active : services)].sort((a,b) => serviceStart(b)-serviceStart(a));
  return upcoming[0]?.id ?? latest[0]?.id ?? "";
}
