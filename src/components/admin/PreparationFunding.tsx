"use client";
import { useRef, useState, type FormEvent } from "react";
import { createExpense, expenseAction } from "@/lib/preparation/repository";
import {
  fundingLabel,
  type Duty,
  type PreparationState,
  type ServicePlan,
} from "@/lib/preparation/model";
import { field, button, type Run } from "./preparationShared";
export default function PreparationFunding({
  task: t,
  plan,
  state,
  run,
  busy,
  refresh,
}: {
  task: Duty;
  plan: ServicePlan;
  state: PreparationState;
  run: Run;
  busy: boolean;
  refresh: () => Promise<void>;
}) {
  const owner = t.owner_id === state.actor,
    available = !plan.cancelled && !plan.needs_review && !t.cancelled,
    f = t.funding;
  const expenseAttempt = useRef<{
    request: string;
    expense: string;
    signature: string;
  } | null>(null);
  const [financeMessage, setFinanceMessage] = useState("");
  const [financeBusy, setFinanceBusy] = useState(false);
  const financeLock = useRef(false);
  async function legacy(
    name:
      | "treasury_decide_expense"
      | "preparation_pay_expense"
      | "treasury_void_expense",
    args: Record<string, unknown>,
  ) {
    if (busy || financeLock.current) return;
    financeLock.current = true;
    setFinanceBusy(true);
    setFinanceMessage("Saving…");
    try {
      await expenseAction(name, args);
      setFinanceMessage("Treasury action confirmed.");
      await refresh();
    } catch (e) {
      setFinanceMessage(
        e instanceof Error
          ? e.message
          : "Treasury could not confirm the action.",
      );
    } finally {
      financeLock.current = false;
      setFinanceBusy(false);
    }
  }
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || financeLock.current) return;
    financeLock.current = true;
    setFinanceBusy(true);
    const v = new FormData(e.currentTarget),
      args = {
        p_service: plan.id,
        p_task: t.id,
        p_version: t.version,
        p_church: v.get("church"),
        p_method: v.get("method"),
        p_category: v.get("category"),
      };
    const signature = JSON.stringify(args);
    if (expenseAttempt.current?.signature !== signature)
      expenseAttempt.current = {
        request: crypto.randomUUID(),
        expense: crypto.randomUUID(),
        signature,
      };
    const attempt = expenseAttempt.current;
    setFinanceMessage("Saving…");
    try {
      await createExpense(
        { ...args, p_expense: attempt.expense },
        attempt.request,
      );
      setFinanceMessage(
        "Expense linked. Approval and payment remain in Treasury.",
      );
      await refresh();
    } catch (e) {
      setFinanceMessage(
        e instanceof Error
          ? e.message
          : "Expense could not be confirmed. Retry.",
      );
    } finally {
      financeLock.current = false;
      setFinanceBusy(false);
    }
  }
  return (
    <fieldset
      disabled={busy || financeBusy}
      className="mt-4 min-w-0 rounded-2xl bg-slate-50 p-4"
    >
      <p className="font-semibold">
        {fundingLabel(f, plan.cancelled || t.cancelled)}
      </p>
      {f && (
        <p className="mt-1 text-sm">
          Requested {f.currency} {Number(f.amount).toLocaleString()}{" "}
          {f.expense_status && `· Ledger: ${f.expense_status}`}
        </p>
      )}
      {!f && available && (owner || plan.can_manage) && (
        <details>
          <summary className="min-h-11 cursor-pointer py-2">
            Request funds for this duty
          </summary>
          <form
            className="grid gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const v = new FormData(e.currentTarget);
              await run("request_funding", t.id, t.version, {
                amount: Number(v.get("amount")),
                currency: v.get("currency"),
              });
            }}
          >
            <label>
              Amount
              <input
                name="amount"
                type="number"
                min="0.01"
                step="0.01"
                required
                className={field}
              />
            </label>
            <label>
              Currency
              <select name="currency" className={field}>
                <option>NGN</option>
                <option>CAD</option>
              </select>
            </label>
            <button disabled={busy} className={button}>
              Send funding request
            </button>
          </form>
        </details>
      )}
      {f?.released && !f.receipt_submitted && owner && (
        <details>
          <summary className="min-h-11 cursor-pointer py-2">
            Submit purchase receipt
          </summary>
          <form
            className="grid gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const v = new FormData(e.currentTarget);
              await run("receipt", t.id, t.version, {
                reference: v.get("reference"),
                actual_amount: Number(v.get("actual")),
              });
            }}
          >
            <label>
              Receipt reference
              <input
                name="reference"
                required
                minLength={3}
                maxLength={160}
                className={field}
              />
            </label>
            <label>
              Actual cost ({f.currency})
              <input
                name="actual"
                type="number"
                min="0.01"
                step="0.01"
                required
                className={field}
              />
            </label>
            <button disabled={busy} className={button}>
              Submit receipt for review
            </button>
          </form>
        </details>
      )}
      {f && state.finance && (
        <details className="mt-2">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">
            Treasury handling
          </summary>
          <p className="mb-3 text-sm">
            Recording an advance does not mark an expense paid. Keep the actual
            handover and receipt references in Treasury.
          </p>
          {(!f.expense_id || f.expense_status === "voided") &&
            state.expense_options?.length > 0 && (
              <form
                className="mb-4 grid gap-3"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const v = new FormData(e.currentTarget);
                  await run("link_expense", t.id, t.version, {
                    expense_id: v.get("expense"),
                  });
                }}
              >
                <label>
                  Link an existing matching expense
                  <select name="expense" required className={field}>
                    <option value="">Choose an expense</option>
                    {state.expense_options
                      .filter(
                        (e) =>
                          e.currency === f.currency &&
                          Number(e.amount) ===
                            Number(f.actual_amount ?? f.amount),
                      )
                      .map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.label} · {e.currency}{" "}
                          {Number(e.amount).toLocaleString()} · {e.status}
                        </option>
                      ))}
                  </select>
                </label>
                <button disabled={busy || financeBusy} className={button}>
                  Link existing expense
                </button>
              </form>
            )}
          {(!f.expense_id || f.expense_status === "voided") && (
            <form onSubmit={create} className="grid gap-3">
              <label>
                Treasury account
                <select name="church" className={field} required>
                  <option value="">Choose your account</option>
                  {state.churches.map((id, i) => (
                    <option key={id} value={id}>
                      Assigned Treasury account {i + 1}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Category
                <select name="category" className={field}>
                  <option value="fuel_generator">Fuel / generator</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label>
                Payment method
                <select name="method" className={field}>
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank transfer</option>
                </select>
              </label>
              <button disabled={busy || financeBusy} className={button}>
                Create and link expense request
              </button>
            </form>
          )}
          {f.expense_status === "requested" && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const v = new FormData(e.currentTarget);
                await legacy("treasury_decide_expense", {
                  p_id: f.expense_id,
                  p_approve: v.get("decision") === "approve",
                  p_note: v.get("note") || null,
                });
              }}
              className="grid gap-3"
            >
              <label>
                Decision
                <select name="decision" className={field}>
                  <option value="approve">Approve</option>
                  <option value="reject">Reject</option>
                </select>
              </label>
              <label>
                Decision note
                <input name="note" maxLength={500} className={field} />
              </label>
              <button disabled={busy || financeBusy} className={button}>
                Record Treasury decision
              </button>
            </form>
          )}
          {f.expense_status === "approved" && !f.released && available && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const v = new FormData(e.currentTarget);
                await run("release", t.id, t.version, {
                  reference: v.get("reference"),
                });
              }}
              className="grid gap-3"
            >
              <label>
                Actual advance handover reference
                <input
                  name="reference"
                  required
                  minLength={3}
                  maxLength={160}
                  className={field}
                />
              </label>
              <button disabled={busy || financeBusy} className={button}>
                Record funds handed over
              </button>
            </form>
          )}
          {f.receipt_submitted && (
            <p className="my-3 break-words text-sm">
              Receipt: {f.receipt_ref ?? "Submitted"} · Actual {f.currency}{" "}
              {Number(f.actual_amount).toLocaleString()}
            </p>
          )}
          {f.receipt_submitted &&
            Number(f.actual_amount) !== Number(f.amount) &&
            !f.balance_recorded && (
              <form
                className="grid gap-3"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const v = new FormData(e.currentTarget);
                  await run("balance", t.id, t.version, {
                    reference: v.get("reference"),
                  });
                }}
              >
                <p className="text-sm">
                  Difference: {f.currency}{" "}
                  {Math.abs(
                    Number(f.actual_amount) - Number(f.amount),
                  ).toLocaleString()}{" "}
                  {Number(f.actual_amount) < Number(f.amount)
                    ? "to return"
                    : "additional funding required"}
                  . Correct the ledger amount through the existing
                  void/replacement process before settlement.
                </p>
                <label>
                  Actual balance adjustment reference
                  <input
                    name="reference"
                    required
                    minLength={3}
                    maxLength={160}
                    className={field}
                  />
                </label>
                <button disabled={busy || financeBusy} className={button}>
                  Record balance adjustment
                </button>
              </form>
            )}
          {f.expense_status === "approved" && f.receipt_submitted && (
            <button
              disabled={busy || financeBusy}
              className={`${button} mt-3`}
              onClick={() =>
                void legacy("preparation_pay_expense", {
                  p_task: t.id,
                  p_expense: f.expense_id,
                })
              }
            >
              Confirm paid expense after receipt review
            </button>
          )}
          {f.expense_id &&
            f.expense_status !== "voided" &&
            f.expense_status !== "paid" && (
              <form
                className="mt-3 grid gap-3"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const v = new FormData(e.currentTarget);
                  await legacy("treasury_void_expense", {
                    p_id: f.expense_id,
                    p_reason: v.get("reason"),
                  });
                }}
              >
                <label>
                  Reason to void for correction
                  <input
                    name="reason"
                    required
                    minLength={5}
                    maxLength={500}
                    className={field}
                  />
                </label>
                <button disabled={busy || financeBusy} className={button}>
                  Void expense for correction
                </button>
              </form>
            )}
          <p role="status" className="mt-3 text-sm">
            {financeMessage}
          </p>
        </details>
      )}
    </fieldset>
  );
}
