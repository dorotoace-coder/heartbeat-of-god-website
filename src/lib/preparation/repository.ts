import { supabase } from "@/lib/supabase";
import type { PreparationState } from "./model";
async function rpc(name: string, args: Record<string, unknown> = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const { data, error } = await supabase
      .rpc(name, args)
      .abortSignal(controller.signal);
    if (error)
      throw Error(
        error.code === "40001"
          ? "This duty changed. Refresh before making another change."
          : error.message ||
              "The save could not be confirmed. Keep your entries and retry.",
      );
    return data;
  } finally {
    clearTimeout(timer);
  }
}
export async function loadPreparation(): Promise<PreparationState> {
  const data = await rpc("preparation_state");
  if (
    !data ||
    typeof data.actor !== "string" ||
    !Array.isArray(data.services) ||
    !Array.isArray(data.tasks)
  )
    throw Error("Service preparation could not load. Refresh to try again.");
  return data;
}
export async function savePreparation(
  args: Record<string, unknown>,
  request: string,
) {
  const data = await rpc("preparation_command", {
    ...args,
    p_request: request,
  });
  if (
    !data ||
    data.id !== args.p_target ||
    data.version !== Number(args.p_version) + 1
  )
    throw Error(
      "The save could not be confirmed. Keep your entries and retry.",
    );
  return data;
}
export async function createExpense(
  args: Record<string, unknown>,
  request: string,
) {
  const data = await rpc("preparation_create_expense", {
    ...args,
    p_request: request,
  });
  if (
    !data ||
    data.id !== args.p_task ||
    data.version !== Number(args.p_version) + 1
  )
    throw Error(
      "The expense link could not be confirmed. Retry the same request.",
    );
  return data;
}
export async function expenseAction(
  name:
    | "treasury_decide_expense"
    | "preparation_pay_expense"
    | "treasury_void_expense",
  args: Record<string, unknown>,
) {
  await rpc(name, args);
}
