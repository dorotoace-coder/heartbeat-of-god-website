import { TIME_LABEL } from "@/lib/pulse/labels";
export const field =
  "mt-1 min-h-11 w-full rounded-xl border border-purple-200 bg-white px-3 py-2 text-slate-950";
export const button =
  "min-h-11 rounded-xl border border-purple-200 bg-white px-4 py-2 font-semibold text-purple-950 disabled:opacity-50";
export type Run = (
  action: string,
  target: string,
  version: number,
  body: Record<string, unknown>,
) => Promise<boolean>;
export function dateLabel(value: string) {
  return (
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Lagos",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value)) + " " + TIME_LABEL
  );
}
