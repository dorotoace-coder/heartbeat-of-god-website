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
