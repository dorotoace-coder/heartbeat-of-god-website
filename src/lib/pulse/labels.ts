/**
 * Visible wording only. Stored values, enum codes, routes and time logic are unchanged:
 * these maps turn a stored code into the words a person sees.
 */

/**
 * The one label for ministry time on Pulse OS screens. Only the wording lives here;
 * the zone itself is set in the time helpers and database functions.
 */
export const TIME_LABEL = "Lagos time";

/** "9:00" → "9:00 Lagos time". */
export const withTimeLabel = (time: string) => `${time} ${TIME_LABEL}`;

type Labels = Readonly<Record<string, string>>;

export const dutyStatusLabels: Labels = { todo: "Not started", in_progress: "In progress", blocked: "Stuck", done: "Done" };
export const dutyResponseLabels: Labels = { pending: "Not replied", accepted: "Can serve", declined: "Can't serve" };
export const mediaPurposeLabels: Labels = { website: "Approved for the website", youtube: "Approved for YouTube", archive: "Kept in private archive" };
export const inquiryStatusLabels: Labels = { pending: "New", reviewed: "Read", contacted: "Replied" };
/** Inquiry types are stored as these exact words; only the chip text changes. */
export const inquiryTypeLabels: Labels = {
  "Prayer Request": "Prayer",
  "First-Timer Card": "Newcomer card",
  "General Inquiry": "Question",
  "Testimony Submission": "Testimony",
  "Department Application": "Wants to serve",
  "Event Registration": "Event sign-up",
  "ILPC 2027 Interest": "ILPC 2027",
  "Media/Sound Inquiry": "Media or sound",
};
export const treasuryLabels: Labels = {
  tithe: "Tithe", sunday_offering: "Sunday offering", seed_offering: "Seed offering", thanksgiving: "Thanksgiving",
  special_offering: "Special offering", pledge_redemption: "Pledge redemption", kces_dues: "KCES dues", donation: "Donation",
  other: "Other", cash: "Cash", bank_transfer: "Bank transfer", pos: "POS", online: "Online",
  income: "Income", expense: "Expense", partnership: "Partnership",
};
export const reviewOutcomeLabels: Labels = { continue: "Continue training", further_preparation: "Further preparation", ready_for_consideration: "Ready for pastoral consideration" };

/** Fallback for a code with no entry: "in_progress" → "In progress". */
export function codeLabel(value: string | null | undefined): string {
  const text = (value ?? "").replaceAll("_", " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

/** A friendly label for a stored code, using the map when it knows the code. */
export function displayLabel(value: string | null | undefined, labels?: Labels): string {
  if (value && labels && Object.prototype.hasOwnProperty.call(labels, value)) return labels[value];
  return codeLabel(value);
}
